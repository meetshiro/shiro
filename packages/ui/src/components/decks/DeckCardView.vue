<script setup lang="ts">
import {
  HOW_CARD,
  PATRON_CARD,
  anchors,
  deckGraph,
  lessonFor,
  type CourseEdition,
  type DeckCard,
  type DeckEdition,
  type DeckFaces,
  type Trail,
} from '@shiro/core'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Map as MapIcon,
  Play,
  RotateCw,
  X,
} from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { stillMotion } from '../../motion'
import DeckFace from './DeckFace.vue'
import DeckWorksheet from './DeckWorksheet.vue'

// One card, large (docs/decks.md), and the ways out of it: the cards it sends you to (Next, as
// printed on its reverse), the cards that lead here, its pair, and the trail of cards followed in
// this sitting, with back and forward like a browser. The arrows walk the deck in its printed order.
/**
 * `paused` while a lesson is open over the card: its keys are the lesson's then. `course` is the
 * edition of the course that comes with the deck (docs/courses.md), when Cloud has given it.
 */
const props = defineProps<{
  edition: DeckEdition
  /** The deck's id, which keeps a template's answers. */
  deck: string
  id: string
  /** A logbook's rows to mark (from 1): where a recipe's "See it done" points. */
  rows?: number[]
  trail: Trail
  paused?: boolean
  course?: CourseEdition | null
}>()
const emit = defineEmits<{
  go: [id: string]
  back: []
  forward: []
  /** A card of the trail, by its place: the trail stays as it is, like a browser's history. */
  jump: [at: number]
  close: []
  map: [id: string]
  lesson: [id: string]
}>()
const { t, n } = useI18n()

const g = computed(() => deckGraph(props.edition))
const card = computed(() => g.value.card(props.id))

interface Shown {
  id: string
  code: string
  name: string
  line: string
  faces: DeckFaces
}
function shown(id: string): Shown | null {
  const e = props.edition
  if (id === PATRON_CARD)
    return {
      id,
      code: '',
      name: e.patron.name,
      line: t('decks.card.patron', { years: e.patron.years }),
      faces: e.patronCard,
    }
  if (id === HOW_CARD)
    return { id, code: '', name: t('decks.card.how'), line: e.howTo.name, faces: e.howCard }
  const c = g.value.card(id)
  if (!c) return null
  const cat = e.categories.find((x) => x.id === c.category)
  return {
    id,
    code: c.id,
    name: c.name,
    line: [cat?.name, c.type].filter(Boolean).join(' · '),
    faces: c,
  }
}
const here = computed(() => shown(props.id))

/**
 * Whether the deck's cards send you to each other. The Practice Deck's don't: a card is taken
 * from a pile by how you feel, so the rest of its pile stands where Next would, and there is
 * nothing to show on a map.
 */
const linked = computed(() => props.edition.cards.some((c) => c.next.length > 0))
/** Where to go from here: Next as printed. The two top cards lead into the deck. */
const nextCards = computed<DeckCard[]>(() => {
  if (props.id === PATRON_CARD) return []
  if (props.id === HOW_CARD) {
    const a = anchors(props.edition)
    return a.length
      ? a
      : props.edition.categories
          .map((c) => g.value.inCategory(c.id)[0])
          .filter((c): c is DeckCard => !!c)
  }
  if (!linked.value) {
    const c = card.value
    return c ? g.value.inCategory(c.category).filter((x) => x.id !== c.id) : []
  }
  return g.value.next(props.id)
})
const fromCards = computed(() => g.value.before(props.id))
/** A logbook's line, each row with its card when the deck has it. */
const logLine = computed(() =>
  (card.value?.line ?? []).map((r, i) => ({
    ...r,
    at: i + 1,
    card: g.value.card(r.card),
    marked: !!props.rows?.includes(i + 1),
  })),
)
/** A template is filled in for the writer's own book, in place of Next. */
const filling = ref(false)
const fillable = computed(() => card.value?.kind === 'template' && card.value.steps.length > 0)
const pair = computed(() => g.value.pair(props.id))
/** The lesson of the deck's course that teaches this card: the first one for the patron. */
const lesson = computed(() => {
  const c = props.course
  if (!c?.lessons.length) return null
  return props.id === PATRON_CARD ? { lesson: c.lessons[0]!, index: 0 } : lessonFor(c, props.id)
})

const at = computed(() => g.value.order.indexOf(props.id))
const step = (d: number) => {
  const id = g.value.order[at.value + d]
  if (id) emit('go', id)
}

const back = ref(false)
watch(
  () => props.id,
  () => {
    back.value = false
    filling.value = false
  },
)
const flip = () => (back.value = !back.value)

const crumbs = computed(() =>
  props.trail.ids.map((id, i) => ({ id, i, label: shown(id)?.code || shown(id)?.name || id })),
)
const trailEl = ref<HTMLElement>()
watch(
  () => props.trail.at,
  async () => {
    await nextTick()
    trailEl.value?.querySelector('[aria-current="step"]')?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: stillMotion() ? 'auto' : 'smooth',
    })
  },
)

function onKey(e: KeyboardEvent) {
  const target = e.target as HTMLElement | null
  const typing = target?.closest?.('input, textarea, select, [role="listbox"]')
  // In a worksheet, keys type and press its buttons; only Escape still closes the card.
  const sheet = target?.closest?.('.deck-worksheet') && e.key !== 'Escape'
  if (typing || sheet || e.defaultPrevented || props.paused) return
  if (e.key === 'Escape') emit('close')
  else if (
    e.key === ' ' ||
    (e.key === 'Enter' && (e.target as HTMLElement).classList.contains('flipper'))
  ) {
    e.preventDefault()
    flip()
  } else if (e.altKey && e.key === 'ArrowLeft') emit('back')
  else if (e.altKey && e.key === 'ArrowRight') emit('forward')
  else if (e.key === 'ArrowLeft') step(-1)
  else if (e.key === 'ArrowRight') step(1)
  else if (/^[1-9]$/.test(e.key)) {
    const c = nextCards.value[Number(e.key) - 1]
    if (c) emit('go', c.id)
  } else return
  e.stopPropagation()
}

// Keys are heard on the window while the card is open: a button that goes disabled under the
// pointer (back, at the start of the trail) drops the focus to the page.
const root = ref<HTMLElement>()
onMounted(() => {
  window.addEventListener('keydown', onKey)
  root.value?.querySelector<HTMLElement>('.flipper')?.focus({ preventScroll: true })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div
    ref="root"
    class="deck-card-view"
    role="dialog"
    aria-modal="true"
    :aria-label="here?.name"
    data-testid="deck-card-view"
  >
    <header class="bar">
      <div class="trail-nav">
        <button
          type="button"
          class="ghost round"
          :disabled="trail.at <= 0"
          :aria-label="t('decks.card.back')"
          :title="t('decks.card.back')"
          data-testid="trail-back"
          @click="emit('back')"
        >
          <ArrowLeft :size="16" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ghost round"
          :disabled="trail.at >= trail.ids.length - 1"
          :aria-label="t('decks.card.forward')"
          :title="t('decks.card.forward')"
          @click="emit('forward')"
        >
          <ArrowRight :size="16" aria-hidden="true" />
        </button>
      </div>
      <ol ref="trailEl" class="trail" :aria-label="t('decks.card.trail')" data-testid="trail">
        <li v-for="c in crumbs" :key="`${c.i}-${c.id}`">
          <button
            type="button"
            :aria-current="c.i === trail.at ? 'step' : undefined"
            @click="emit('jump', c.i)"
          >
            {{ c.label }}
          </button>
        </li>
      </ol>
      <button
        v-if="linked"
        type="button"
        class="ghost"
        data-testid="card-on-map"
        @click="emit('map', id)"
      >
        <MapIcon :size="15" aria-hidden="true" />
        <span class="label">{{ t('decks.card.onMap') }}</span>
      </button>
      <button
        type="button"
        class="ghost round"
        :aria-label="t('decks.close')"
        @click="emit('close')"
      >
        <X :size="17" aria-hidden="true" />
      </button>
    </header>

    <div v-if="here" class="stage">
      <aside v-if="linked" class="side from" :aria-label="t('decks.card.from')">
        <h3 class="t-section-title">{{ t('decks.card.from') }}</h3>
        <ul v-if="fromCards.length">
          <li v-for="c in fromCards" :key="c.id">
            <button type="button" class="go" @click="emit('go', c.id)">
              <DeckFace :file="c.front" :alt="''" class="thumb" />
              <span
                ><b>{{ c.id }}</b> {{ c.name }}</span
              >
            </button>
          </li>
        </ul>
        <p v-else class="none">{{ t('decks.card.fromNone') }}</p>
      </aside>
      <span v-else class="side from" aria-hidden="true" />

      <div class="centre">
        <button
          type="button"
          class="flipper"
          :class="{ back, turned: card?.turned }"
          :aria-label="back ? t('decks.card.toFront') : t('decks.card.toBack')"
          data-testid="flipper"
          @click="flip"
        >
          <span class="in">
            <DeckFace :file="here.faces.front" :alt="here.name" :turned="card?.turned" class="fc" />
            <DeckFace
              :file="here.faces.reverse"
              :alt="t('decks.card.reverseOf', { name: here.name })"
              :turned="card?.turned"
              class="fc r"
            />
          </span>
        </button>
        <div class="caption">
          <p class="line">
            <b v-if="here.code">{{ here.code }}</b>
            {{ here.line }}
          </p>
          <div class="acts">
            <button type="button" class="pill" @click="flip">
              <RotateCw :size="14" aria-hidden="true" />
              {{ back ? t('decks.card.toFront') : t('decks.card.toBack') }}
            </button>
            <button
              v-if="pair && card"
              type="button"
              class="pill"
              data-testid="pair"
              @click="emit('go', pair.id)"
            >
              {{ t(`decks.pair.${card.kind}`, { code: pair.id }) }}
            </button>
            <button
              v-if="fillable"
              type="button"
              class="pill"
              :aria-pressed="filling"
              data-testid="card-fill"
              @click="filling = !filling"
            >
              {{ t('decks.card.fill') }}
            </button>
            <button
              v-if="lesson"
              type="button"
              class="pill solid"
              data-testid="card-lesson"
              @click="emit('lesson', lesson.lesson.id)"
            >
              <Play :size="13" aria-hidden="true" />
              {{ t('decks.card.lesson', { at: lesson.index + 1, minutes: lesson.lesson.minutes }) }}
            </button>
          </div>
          <div class="order">
            <button
              type="button"
              class="ghost round"
              :disabled="at <= 0"
              :aria-label="t('decks.card.prev')"
              @click="step(-1)"
            >
              <ChevronLeft :size="16" aria-hidden="true" />
            </button>
            <span>{{
              t('decks.card.of', { at: n(at + 1, 'count'), of: n(g.order.length, 'count') })
            }}</span>
            <button
              type="button"
              class="ghost round"
              :disabled="at >= g.order.length - 1"
              :aria-label="t('decks.card.nextInDeck')"
              @click="step(1)"
            >
              <ChevronRight :size="16" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <aside v-if="filling && card" class="side to sheet" :aria-label="t('decks.card.fill')">
        <h3 class="t-section-title">{{ t('decks.recipe.yourBook') }}</h3>
        <DeckWorksheet
          :deck="deck"
          :sheet="`card:${card.id}`"
          :title="`${card.id} ${card.name}`"
          :rows="card.steps"
          :cards="[card]"
        />
      </aside>
      <aside v-else-if="logLine.length" class="side to" :aria-label="t('decks.card.line')">
        <h3 class="t-section-title">{{ t('decks.card.line') }}</h3>
        <ol class="log" data-testid="log-line">
          <li v-for="r in logLine" :key="r.at" :class="{ marked: r.marked }">
            <button
              type="button"
              class="go"
              :disabled="!r.card"
              :data-row="r.at"
              @click="r.card && emit('go', r.card.id)"
            >
              <DeckFace v-if="r.card" :file="r.card.front" :alt="''" class="thumb" />
              <span>
                <b>{{ r.card?.id ?? '' }}</b> {{ r.card?.name ?? '' }}
                <small>{{ r.text }}</small>
              </span>
            </button>
          </li>
        </ol>
      </aside>
      <aside
        v-else
        class="side to"
        :aria-label="linked || id === HOW_CARD ? t('decks.card.next') : t('decks.card.inPile')"
      >
        <h3 class="t-section-title">
          {{ linked || id === HOW_CARD ? t('decks.card.next') : t('decks.card.inPile') }}
        </h3>
        <ul v-if="nextCards.length" data-testid="next-cards">
          <li v-for="(c, i) in nextCards" :key="c.id">
            <button type="button" class="go big" @click="emit('go', c.id)">
              <DeckFace :file="c.front" :alt="''" class="thumb" />
              <span>
                <b>{{ c.id }}</b> {{ c.name }}
                <small>{{ c.for }}</small>
              </span>
              <kbd v-if="i < 9" aria-hidden="true">{{ i + 1 }}</kbd>
            </button>
          </li>
        </ul>
        <p v-else-if="id === 'patron'" class="none">
          <button type="button" class="go plain" @click="emit('go', 'how')">
            {{ t('decks.card.toHow') }}
          </button>
        </p>
        <p v-else class="none">{{ t('decks.card.nextNone') }}</p>
      </aside>
    </div>
    <p class="keys" aria-hidden="true">
      {{ linked ? t('decks.card.keys') : t('decks.card.keysPile') }}
    </p>
  </div>
</template>

<style scoped>
.deck-card-view {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-5) var(--space-3);
  color: var(--focus-dusk-ink);
  background: color-mix(in srgb, var(--deck-deep) 90%, transparent);
  backdrop-filter: blur(6px);
}
.bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}
.trail-nav {
  display: flex;
  gap: 2px;
}
.trail {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-x: auto;
  scrollbar-width: none;
}
.trail li {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
.trail li + li::before {
  content: '›';
  opacity: 0.4;
}
.trail button {
  font: var(--type-ui-small);
  font-variant-numeric: tabular-nums;
  color: inherit;
  opacity: 0.6;
  background: none;
  border: 0;
  padding: 4px 6px;
  border-radius: var(--radius-sm);
  white-space: nowrap;
}
.trail button[aria-current='step'] {
  opacity: 1;
  font-weight: 600;
  background: color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
}
button {
  cursor: pointer;
}
.ghost {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
  color: inherit;
  border-radius: var(--radius-md);
  padding: 7px 10px;
  font: var(--type-ui-small);
}
.ghost:hover:not(:disabled) {
  background: color-mix(in srgb, var(--focus-dusk-ink) 18%, transparent);
}
.ghost:disabled {
  opacity: 0.3;
  cursor: default;
}
.round {
  padding: 7px;
}
.stage {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 240px) auto minmax(0, 300px);
  justify-content: center;
  gap: var(--space-6);
  align-items: center;
}
.side {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-2);
  min-height: 0;
  overflow: auto;
}
.side h3 {
  margin: 0;
  color: inherit;
  opacity: 0.6;
}
.side ul {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.go {
  display: grid;
  grid-template-columns: 34px 1fr auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: inherit;
  text-align: left;
  font: var(--type-ui-small);
}
.go.big {
  grid-template-columns: 52px 1fr auto;
  font: var(--type-ui-body);
}
.go:hover,
.go:focus-visible {
  background: color-mix(in srgb, var(--focus-dusk-ink) 12%, transparent);
}
.go small {
  display: block;
  opacity: 0.65;
  font: var(--type-ui-meta);
  margin-top: 2px;
}
.go.plain {
  display: inline;
  padding: 4px 6px;
  text-decoration: underline;
}
.thumb {
  --deck-radius: 3px;
  box-shadow: 0 4px 10px -6px var(--focus-dusk-veil);
}
kbd {
  font: var(--type-ui-meta);
  opacity: 0.45;
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 30%, transparent);
  border-radius: 4px;
  padding: 0 5px;
}
.none {
  margin: 0;
  opacity: 0.55;
  font: var(--type-ui-small);
}
.centre {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  min-height: 0;
  height: 100%;
}
.flipper {
  flex: 1;
  min-height: 0;
  height: 100%;
  max-height: 600px;
  aspect-ratio: 70 / 120;
  perspective: 1600px;
  padding: 0;
  border: 0;
  background: none;
  border-radius: 10px;
}
.flipper.turned {
  flex: none;
  height: auto;
  /* A landscape card: its width is set, since the centre column takes the width of what it holds. */
  width: min(640px, calc(48 * var(--vw)), calc(100 * var(--vh) * 0.6 * 120 / 70));
  max-height: none;
  aspect-ratio: 120 / 70;
}
.flipper:focus-visible {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 6px;
}
.in {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 600ms cubic-bezier(0.3, 0.7, 0.2, 1);
}
.flipper.back .in {
  transform: rotateY(180deg);
}
.fc {
  --deck-radius: 10px;
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  box-shadow: 0 30px 60px -20px var(--focus-dusk-veil);
}
.fc.r {
  transform: rotateY(180deg);
}
.log {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.log .marked .go {
  background: color-mix(in srgb, var(--deck-glow, var(--rail)) 22%, transparent);
  border-radius: var(--radius-md);
}
.sheet {
  overflow: auto;
}
.caption {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  text-align: center;
}
.line {
  margin: 0;
  font: var(--type-ui-small);
  opacity: 0.75;
}
.line b {
  margin-right: 6px;
  opacity: 1;
}
.acts {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: var(--radius-pill);
  padding: 6px 12px;
  font: var(--type-ui-small);
  color: inherit;
  background: color-mix(in srgb, var(--focus-dusk-ink) 12%, transparent);
}
.pill:hover {
  background: color-mix(in srgb, var(--focus-dusk-ink) 20%, transparent);
}
.pill.solid {
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  font-weight: 600;
}
.order {
  display: flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}
.keys {
  margin: 0;
  text-align: center;
  font: var(--type-ui-meta);
  opacity: 0.4;
}
@media (max-width: 899px) {
  .deck-card-view {
    overflow: auto;
    padding: var(--space-3);
  }
  .stage {
    flex: none;
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: 'centre' 'to' 'from';
    align-items: start;
  }
  .centre {
    grid-area: centre;
    height: auto;
  }
  .flipper {
    height: min(62 * var(--vh), 520px);
    max-width: 100%;
    flex: none;
  }
  .flipper.turned {
    height: auto;
    width: 100%;
  }
  .side {
    overflow: visible;
  }
  .to {
    grid-area: to;
  }
  .from {
    grid-area: from;
  }
  .label,
  .keys {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .in {
    transition: none;
  }
}
</style>
