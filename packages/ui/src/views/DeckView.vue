<script setup lang="ts">
import {
  courseMinutes,
  HOW_CARD,
  PATRON_CARD,
  back as trailBack,
  deckGraph,
  emptyTrail,
  follow,
  forward as trailForward,
  jump as trailJump,
  searchCards,
  type Trail,
} from '@shiro/core'
import { ArrowLeft, FileText, Play, Search } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import CoursePlayer from '../components/courses/CoursePlayer.vue'
import DeckCardView from '../components/decks/DeckCardView.vue'
import DeckFace from '../components/decks/DeckFace.vue'
import DeckRecipe from '../components/decks/DeckRecipe.vue'
import DeckWrong from '../components/decks/DeckWrong.vue'
import DeckMap from '../components/decks/DeckMap.vue'
import DeckOpening from '../components/decks/DeckOpening.vue'
import DeckPlay from '../components/decks/DeckPlay.vue'
import { deckVars } from '../components/decks/deckStyle'
import { useCoursesStore } from '../stores/courses'
import { useDecksStore } from '../stores/decks'

// A deck, opened (docs/decks.md). The lid holds the workbook and a way to the course that comes
// with the deck (docs/courses.md), whose lessons also open from the cards they teach. Inside are the patron
// card and the how-to-play card on top, then one pile per category in the deck's order. The map
// shows where each card leads; Play lays the cards out the deck's own way. The cards stay apart
// from the writer's projects: they link to each other and to nothing else.
const props = defineProps<{ deckId: string }>()
const { t, n } = useI18n()
const route = useRoute()
const router = useRouter()
const decks = useDecksStore()
const courses = useCoursesStore()

const deck = computed(() => decks.pack(props.deckId))
const edition = computed(() => (deck.value ? decks.edition(deck.value) : null))
const g = computed(() => (edition.value ? deckGraph(edition.value) : null))
/** The course that comes with the deck, once Cloud has given it. */
const course = computed(() => courses.forDeck(deck.value?.course))
const courseEdition = computed(() => (course.value ? courses.edition(course.value.course) : null))

type Tab = 'wrong' | 'cards' | 'map' | 'play'
/**
 * The Practice Deck opens on its way of playing, since it is played before each session; its
 * cards link to no other card, so it has no map.
 */
const practice = computed(() => deck.value?.play === 'practice')
/** A deck with recipes opens on What's wrong (docs/decks.md): a problem first, then the cards. */
const wrong = computed(() => !!edition.value?.recipes?.length)
const first = computed<Tab>(() => (practice.value ? 'play' : wrong.value ? 'wrong' : 'cards'))
const tab = computed<Tab>(() => {
  const v = route.query.view
  if (v === 'map' && practice.value) return first.value
  if (v === 'wrong' && !wrong.value) return first.value
  return v === 'map' || v === 'play' || v === 'cards' || v === 'wrong' ? v : first.value
})
/** The recipe open on What's wrong: `?recipe=<id>`. */
const recipe = computed(() => {
  const id = route.query.recipe
  return typeof id === 'string' ? edition.value?.recipes?.find((r) => r.id === id) : undefined
})
const openRecipe = (id: string | undefined) => setQuery({ recipe: id })
const seeDone = (id: string, rows: number[]) => setQuery({ card: id, rows: rows.join(',') })
const setQuery = (q: Record<string, string | undefined>) =>
  router.replace({ query: { ...route.query, ...q } })
const show = (v: Tab) => setQuery({ view: v === first.value ? undefined : v, recipe: undefined })

// ------------------------------------------------------------------------------ the opening

const opening = ref(false)
watch(
  deck,
  (d) => {
    if (d && decks.isNew(d.id)) opening.value = true
  },
  { immediate: true },
)
function opened() {
  opening.value = false
  if (deck.value) decks.markOpened(deck.value.id)
  decks.arrived = null
}
/** The ticket from the box: the deck is opened, and the course's first lesson plays. */
function openedToWatch() {
  opened()
  watchCourse()
}

// ------------------------------------------------------------------------------ the cards

const pile = ref<string | null>(null)
const pileId = computed(() => pile.value ?? edition.value?.categories[0]?.id ?? '')
const piles = computed(() =>
  (edition.value?.categories ?? []).map((c) => {
    const cards = g.value?.inCategory(c.id) ?? []
    return { ...c, cards, first: cards[0] }
  }),
)
const spread = computed(() => piles.value.find((p) => p.id === pileId.value))
/** The piles of the way of playing, then the extras that lie beside it (docs/decks.md). */
const pileGroups = computed(() => {
  const main = piles.value.filter((p) => !p.extra)
  const extras = piles.value.filter((p) => p.extra)
  return [
    { id: 'cards', title: t('decks.theCards'), piles: main },
    ...(extras.length ? [{ id: 'extras', title: t('decks.extras'), piles: extras }] : []),
  ]
})

const query = ref('')
const found = computed(() =>
  edition.value && query.value.trim() ? searchCards(edition.value, query.value) : null,
)

// ------------------------------------------------------------------------------ one card

const trail = ref<Trail>(emptyTrail())
const cardId = computed(() => {
  const c = route.query.card
  if (typeof c !== 'string' || !g.value) return null
  return c === PATRON_CARD || c === HOW_CARD || g.value.card(c) ? c : null
})
watch(
  cardId,
  (id) => {
    if (id) trail.value = follow(trail.value, id)
  },
  { immediate: true },
)
const open = (id: string) => setQuery({ card: id, rows: undefined })
const close = () => setQuery({ card: undefined, rows: undefined })
/** A logbook opened at some rows of its line (a recipe's "See it done"): `?rows=4,5,6`. */
const logRows = computed(() => {
  const r = route.query.rows
  return typeof r === 'string'
    ? r
        .split(',')
        .map(Number)
        .filter((n) => n > 0)
    : undefined
})
function stepTrail(to: Trail) {
  trail.value = to
  const id = to.ids[to.at]
  if (id) setQuery({ card: id })
}
const mapPick = ref<string | null>(null)
function toMap(id: string) {
  mapPick.value = id
  setQuery({ card: undefined, view: 'map' })
}

// ------------------------------------------------------------------------------ the lid

// A lesson plays over the deck when the writer holds the course; otherwise its page opens.
const lessonId = ref<string | null>(null)
const lesson = computed(() => (course.value?.held ? lessonId.value : null))
function playLesson(id: string) {
  if (!course.value) return
  if (course.value.held) lessonId.value = id
  else void router.push({ name: 'course', params: { courseId: course.value.course.id } })
}
function watchCourse() {
  if (!course.value) return
  const next = courses.next(course.value)
  if (course.value.held && next) playLesson(next.lesson.id)
  else void router.push({ name: 'course', params: { courseId: course.value.course.id } })
}
const saving = ref<'idle' | 'busy' | 'saved' | 'failed'>('idle')
async function saveWorkbook() {
  if (!deck.value) return
  saving.value = 'busy'
  const r = await decks.saveWorkbook(deck.value)
  saving.value = r === 'cancelled' ? 'idle' : r
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || cardId.value || lesson.value) return
  if ((e.target as HTMLElement | null)?.closest('input, textarea, select')) return
  void router.push({ name: 'home' })
}
</script>

<template>
  <div
    v-if="deck && edition"
    class="deck-view"
    :style="deckVars(deck)"
    :data-deck="deck.id"
    data-testid="deck-view"
    @keydown="onKey"
  >
    <header class="top">
      <RouterLink :to="{ name: 'home' }" class="home">
        <ArrowLeft :size="16" aria-hidden="true" />
        {{ t('decks.home') }}
      </RouterLink>
      <h1>{{ edition.title }}</h1>
      <nav class="tabs" :aria-label="t('decks.views')">
        <button
          v-if="wrong"
          type="button"
          :aria-pressed="tab === 'wrong'"
          data-testid="tab-wrong"
          @click="show('wrong')"
        >
          {{ t('decks.tabs.wrong') }}
        </button>
        <button
          type="button"
          :aria-pressed="tab === 'cards'"
          data-testid="tab-cards"
          @click="show('cards')"
        >
          {{ t('decks.tabs.cards') }}
        </button>
        <button
          v-if="!practice"
          type="button"
          :aria-pressed="tab === 'map'"
          data-testid="tab-map"
          @click="show('map')"
        >
          {{ t('decks.tabs.map') }}
        </button>
        <button
          type="button"
          :aria-pressed="tab === 'play'"
          data-testid="tab-play"
          @click="show('play')"
        >
          {{ edition.howTo.name || t('decks.tabs.play') }}
        </button>
      </nav>
      <label v-if="tab === 'cards'" class="find">
        <Search :size="15" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          :placeholder="t('decks.find')"
          :aria-label="t('decks.find')"
        />
      </label>
    </header>

    <div class="body">
      <aside class="lid" :aria-label="t('decks.lid.label')">
        <DeckFace :file="edition.box" :alt="edition.title" class="lid-face" />
        <p class="tagline">{{ edition.tagline }}</p>
        <template v-if="course && courseEdition">
          <h2 class="t-section-title">{{ t('decks.lid.courseTitle') }}</h2>
          <div class="course" data-testid="deck-course">
            <span class="course-line">{{
              t(
                'decks.lid.course',
                { n: courseEdition.lessons.length, minutes: courseMinutes(courseEdition) },
                courseEdition.lessons.length,
              )
            }}</span>
            <button type="button" class="watch" data-testid="deck-watch" @click="watchCourse">
              <Play :size="12" aria-hidden="true" />
              {{ t('decks.lid.watch') }}
            </button>
            <RouterLink
              :to="{ name: 'course', params: { courseId: course.course.id } }"
              class="course-page"
            >
              {{ t('decks.lid.coursePage') }}
            </RouterLink>
          </div>
        </template>
        <!-- The Practice Deck is a gift: no workbook is coming to it. -->
        <template v-if="edition.workbook || !practice">
          <h2 class="t-section-title">{{ t('decks.lid.workbook') }}</h2>
          <div v-if="edition.workbook" class="workbook">
            <FileText :size="20" aria-hidden="true" />
            <div>
              <b>{{ t('decks.lid.workbookName', { title: edition.title }) }}</b>
              <small v-if="edition.workbook.pages">{{
                t(
                  'decks.lid.pages',
                  { n: n(edition.workbook.pages, 'count') },
                  edition.workbook.pages,
                )
              }}</small>
              <button type="button" :disabled="saving === 'busy'" @click="saveWorkbook">
                {{
                  saving === 'saved'
                    ? t('decks.lid.saved')
                    : saving === 'failed'
                      ? t('decks.lid.failed')
                      : t('decks.lid.save')
                }}
              </button>
            </div>
          </div>
          <p v-else class="quiet">{{ t('decks.lid.workbookSoon') }}</p>
        </template>
        <p v-if="decks.whole" class="quiet">{{ t('decks.lid.offline') }}</p>
      </aside>

      <main class="inside">
        <template v-if="tab === 'wrong' && edition.recipes">
          <DeckRecipe
            v-if="recipe"
            :edition="edition"
            :deck="deck.id"
            :recipe="recipe"
            @back="openRecipe(undefined)"
            @card="open"
            @see="seeDone"
          />
          <DeckWrong v-else :edition="edition" @recipe="openRecipe" @card="open" />
        </template>
        <template v-else-if="tab === 'cards'">
          <section v-if="found" class="results" data-testid="deck-results">
            <h2 class="spread-title">
              {{
                found.length
                  ? t('decks.found', { n: found.length, query: query.trim() }, found.length)
                  : t('decks.foundNone', { query: query.trim() })
              }}
            </h2>
            <ul class="fan grid">
              <li v-for="c in found" :key="c.id">
                <button type="button" :data-card="c.id" @click="open(c.id)">
                  <DeckFace :file="c.front" :alt="c.name" />
                  <small>{{ c.id }} · {{ c.name }}</small>
                </button>
              </li>
            </ul>
          </section>
          <template v-else>
            <section>
              <h2 class="t-section-title over">{{ t('decks.onTop') }}</h2>
              <div class="on-top">
                <button type="button" data-card="patron" @click="open(PATRON_CARD)">
                  <DeckFace :file="edition.patronCard.front" :alt="edition.patron.name" />
                  <small>{{ t('decks.patron', { name: edition.patron.name }) }}</small>
                </button>
                <button type="button" data-card="how" @click="open(HOW_CARD)">
                  <DeckFace :file="edition.howCard.front" :alt="t('decks.card.how')" />
                  <small>{{ t('decks.card.how') }} · {{ edition.howTo.name }}</small>
                </button>
              </div>
            </section>
            <section v-for="group in pileGroups" :key="group.id" :data-group="group.id">
              <h2 class="t-section-title over">{{ group.title }}</h2>
              <div class="piles">
                <button
                  v-for="p in group.piles"
                  :key="p.id"
                  type="button"
                  class="pile"
                  :aria-pressed="p.id === pileId"
                  :data-pile="p.id"
                  @click="pile = p.id"
                >
                  <span class="stack">
                    <i /><i />
                    <DeckFace v-if="p.first" :file="p.first.front" :alt="''" class="top-card" />
                  </span>
                  <b>{{ p.name }}</b>
                  <small>{{
                    t('decks.pile', { hint: p.hint, n: n(p.cards.length, 'count') }, p.cards.length)
                  }}</small>
                </button>
              </div>
            </section>
            <section v-if="spread" class="spread" data-testid="deck-spread">
              <h2 class="spread-title">
                <em>{{ spread.name }}</em> {{ spread.hint }}
              </h2>
              <ul class="fan">
                <li v-for="c in spread.cards" :key="c.id">
                  <button type="button" :data-card="c.id" @click="open(c.id)">
                    <DeckFace :file="c.front" :alt="c.name" />
                    <small>{{ c.id }} · {{ c.name }}</small>
                  </button>
                </li>
              </ul>
              <p v-if="edition.cards.length < edition.total" class="quiet">
                {{
                  t('decks.partial', {
                    n: n(edition.cards.length, 'count'),
                    of: n(edition.total, 'count'),
                  })
                }}
              </p>
            </section>
          </template>
        </template>
        <DeckMap
          v-else-if="tab === 'map'"
          :edition="edition"
          :selected="mapPick ?? trail.ids[trail.at] ?? null"
          @select="mapPick = $event"
          @open="open"
        />
        <DeckPlay v-else :deck="deck" :edition="edition" :reading="cardId" @open="open" />
      </main>
    </div>

    <DeckCardView
      v-if="cardId"
      :id="cardId"
      :edition="edition"
      :deck="deck.id"
      :rows="logRows"
      :trail="trail"
      :paused="!!lesson"
      :course="courseEdition"
      @go="open"
      @jump="stepTrail(trailJump(trail, $event))"
      @back="stepTrail(trailBack(trail))"
      @forward="stepTrail(trailForward(trail))"
      @close="close"
      @map="toMap"
      @lesson="playLesson"
    />
    <CoursePlayer
      v-if="course && lesson"
      :listing="course"
      :start="lesson"
      @go="lessonId = $event"
      @close="lessonId = null"
    />
    <DeckOpening
      v-if="opening"
      :edition="edition"
      :course="course"
      :arrived="decks.arrived === deck.id"
      :numeral="deck.numeral"
      @done="opened"
      @watch="openedToWatch"
    />
  </div>
  <div v-else class="deck-missing" data-testid="deck-missing">
    <p>
      {{
        decks.state === 'loading'
          ? t('decks.loading')
          : t(decks.appStore ? 'appStore.deck' : 'decks.missing')
      }}
    </p>
    <RouterLink :to="{ name: 'home' }">{{ t('decks.home') }}</RouterLink>
  </div>
</template>

<style scoped>
.deck-view {
  position: fixed;
  inset: 0;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  color: var(--focus-dusk-ink);
  background:
    radial-gradient(
      120% 80% at 70% 0%,
      color-mix(in srgb, var(--deck-glow) 55%, transparent),
      transparent 60%
    ),
    var(--deck-night);
  padding-top: env(safe-area-inset-top, 0px);
}
button {
  cursor: pointer;
  color: inherit;
  font: inherit;
}
.top {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: 12px max(22px, env(safe-area-inset-right, 0px)) 12px
    max(22px, env(safe-area-inset-left, 0px));
  border-bottom: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
  /* Room for the desktop window's own buttons. */
  -webkit-app-region: drag;
}
.top > * {
  -webkit-app-region: no-drag;
}
.home {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px 6px 6px;
  border-radius: var(--radius-md);
  color: inherit;
  opacity: 0.8;
  text-decoration: none;
  font: var(--type-ui-small);
}
.home:hover {
  opacity: 1;
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
h1 {
  /* Room for the serif's descenders, which an ellipsis crops at its edge; the margin keeps the layout. */
  margin: -0.2em 0;
  padding-block: 0.2em;
  font: 500 22px/1.1 var(--font-serif);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.tabs {
  display: flex;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--focus-dusk-ink) 9%, transparent);
  margin-right: auto;
}
.tabs button {
  border: 0;
  background: none;
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  font: var(--type-ui-small);
  opacity: 0.75;
}
.tabs button[aria-pressed='true'] {
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  opacity: 1;
  font-weight: 600;
}
.find {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk-ink) 9%, transparent);
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
}
.find input {
  width: 200px;
  border: 0;
  background: none;
  color: inherit;
  font: var(--type-ui-small);
  padding: 7px 0;
  outline: none;
}
.find input::placeholder {
  color: color-mix(in srgb, var(--focus-dusk-ink) 55%, transparent);
}
.body {
  display: grid;
  grid-template-columns: 270px minmax(0, 1fr);
  min-height: 0;
}
.lid {
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
  background: color-mix(in srgb, var(--deck-deep) 35%, transparent);
  border-right: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
.lid-face {
  width: 108px;
  --deck-radius: 4px;
  box-shadow: 0 12px 26px -10px var(--focus-dusk-veil);
}
.tagline {
  margin: 0;
  font: italic 16px/1.35 var(--font-serif);
  opacity: 0.85;
}
.lid h2,
.over {
  margin: var(--space-2) 0 0;
  color: inherit;
  opacity: 0.62;
}
.course {
  display: grid;
  gap: 8px;
  padding: 10px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk-ink) 7%, transparent);
  font: var(--type-ui-small);
}
.course-line {
  opacity: 0.8;
}
.watch {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 0;
  border-radius: var(--radius-sm);
  padding: 5px 10px;
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  font: var(--type-ui-meta);
  font-weight: 600;
  cursor: pointer;
}
.course-page {
  font: var(--type-ui-meta);
  color: inherit;
  opacity: 0.7;
}
.workbook {
  display: grid;
  grid-template-columns: 24px 1fr;
  gap: 10px;
  padding: 10px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk-ink) 7%, transparent);
  font: var(--type-ui-small);
}
.workbook small {
  display: block;
  opacity: 0.6;
}
.workbook button {
  margin-top: 6px;
  border: 0;
  border-radius: var(--radius-sm);
  padding: 5px 10px;
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  font: var(--type-ui-meta);
  font-weight: 600;
}
.quiet {
  margin: 0;
  font: var(--type-ui-meta);
  opacity: 0.55;
  line-height: 1.45;
}
.inside {
  min-width: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  padding: var(--space-5) var(--space-6) var(--space-7);
}
.on-top {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-5);
  margin-top: var(--space-3);
}
.on-top button,
.fan button {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 128px;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
}
.on-top small,
.fan small {
  font: var(--type-ui-meta);
  opacity: 0.72;
}
.on-top .deck-face,
.fan .deck-face,
.stack .top-card {
  box-shadow: 0 10px 22px -12px var(--focus-dusk-veil);
  transition: transform 250ms var(--ease);
}
.on-top button:hover .deck-face,
.fan button:hover .deck-face,
.on-top button:focus-visible .deck-face,
.fan button:focus-visible .deck-face {
  transform: translateY(-6px);
}
.piles {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 120px));
  gap: 22px;
  margin-top: var(--space-3);
}
.pile {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  margin: -8px;
  border: 0;
  border-radius: var(--radius-lg);
  background: none;
  text-align: left;
}
.pile[aria-pressed='true'] {
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
.stack {
  position: relative;
  aspect-ratio: 70 / 120;
  margin-bottom: 4px;
}
.stack i {
  position: absolute;
  inset: 0;
  border-radius: 6px;
  background: color-mix(in srgb, var(--focus-dusk-ink) 16%, transparent);
}
.stack i:first-child {
  transform: translate(6px, -6px) rotate(2.5deg);
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
.stack i:nth-child(2) {
  transform: translate(3px, -3px) rotate(1deg);
}
.stack .top-card {
  position: absolute;
  inset: 0;
}
.pile:hover .top-card {
  transform: translateY(-4px);
}
.pile b {
  font: var(--type-ui-body-strong);
}
.pile small {
  font: var(--type-ui-meta);
  opacity: 0.62;
}
.spread-title {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-small);
  opacity: 0.85;
}
.spread-title em {
  font: 500 19px/1 var(--font-serif);
  font-style: normal;
  margin-right: 8px;
}
.fan {
  display: flex;
  gap: 0;
  margin: 0;
  padding: 14px 6px 18px;
  list-style: none;
  overflow-x: auto;
}
.fan li {
  flex: none;
  margin-right: -10px;
}
.fan li:nth-child(odd) .deck-face {
  rotate: -1.2deg;
}
.fan li:nth-child(even) .deck-face {
  rotate: 1deg;
}
.fan li:hover {
  position: relative;
  z-index: 2;
}
.fan small {
  padding-right: 16px;
}
.fan.grid {
  flex-wrap: wrap;
  gap: var(--space-5) var(--space-4);
}
.fan.grid li {
  margin-right: 0;
}
.deck-missing {
  display: grid;
  place-content: center;
  gap: var(--space-3);
  min-height: calc(100 * var(--vh));
  text-align: center;
  color: var(--ink-muted);
}
@media (max-width: 1099px) {
  .piles {
    grid-template-columns: repeat(3, minmax(0, 120px));
  }
}
@media (max-width: 699px) {
  .top {
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-3);
    padding: 10px 14px;
  }
  .tabs {
    order: 3;
    margin-right: 0;
  }
  .find {
    order: 4;
    flex: 1;
  }
  .find input {
    width: 100%;
  }
  .body {
    grid-template-columns: minmax(0, 1fr);
    overflow: auto;
    grid-template-rows: auto auto;
  }
  .inside {
    overflow: visible;
    padding: var(--space-4) 16px var(--space-6);
  }
  .lid {
    order: 2;
    overflow: visible;
    border-right: 0;
    border-top: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
    padding: var(--space-4) 16px var(--space-6);
  }
  .piles {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .on-top .deck-face,
  .fan .deck-face,
  .stack .top-card {
    transition: none;
  }
}
</style>
