<script setup lang="ts">
import {
  deal,
  deckGraph,
  flawsOf,
  intoLine,
  prescriptionsOf,
  ringsOf,
  spineChoices,
  startSpine,
  type DeckCard,
  type DeckEdition,
  type DeckPack,
  type Laid,
} from '@shiro/core'
import { Check, Plus, X } from 'lucide-vue-next'
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDecksStore } from '../../stores/decks'
import { canDrawTable } from '../../decks/gpu'
import { useDeckTables } from '../../decks/tables'
import DeckFace from './DeckFace.vue'
import DeckPractice from './DeckPractice.vue'
import DeckTable from './DeckTable.vue'

// Each deck's own way of playing (docs/decks.md), on a table kept on this device: the spine
// (Story), the interview (Character), the path (Knowledge), flaw and fix (Style), the diagnosis
// (Revision) and the practice (the Practice Deck: a pile for how you feel, one card from it).
// What is written here stays with the deck; nothing goes into a project.
const props = defineProps<{ deck: DeckPack; edition: DeckEdition; reading?: string | null }>()
const emit = defineEmits<{ open: [id: string] }>()
const { t, n } = useI18n()
const decks = useDecksStore()

const g = computed(() => deckGraph(props.edition))
const table = computed(() => decks.table(props.deck.id))
const card = (id: string) => g.value.card(id)

/** A two-step button: the first click asks, the second does it. */
const asking = ref<string | null>(null)
function confirm(key: string, run: () => void) {
  if (asking.value === key) {
    asking.value = null
    run()
  } else asking.value = key
}

// ------------------------------------------------------------------------------ the spine

// The spine is played on the 3D table (DeckTable). A machine that can't draw it, or a table that
// fails to start, lays the open table's line out flat as a row instead.
const tables = useDeckTables(
  toRef(() => props.deck.id),
  toRef(() => props.edition),
)
const onTable = ref(props.deck.play === 'spine' && canDrawTable())
const practice = computed(() => props.deck.play === 'practice')
const line = computed<Laid[]>(() => tables.layout.value.line)
const gap = ref<number | null>(null)
const choices = computed(() =>
  gap.value === null ? [] : spineChoices(props.edition, line.value, gap.value),
)
const leads = computed(() => {
  if (gap.value === null) return new Set<string>()
  const before = line.value[gap.value - 1]?.id
  const after = line.value[gap.value]?.id
  return new Set([
    ...(before ? g.value.next(before).map((c) => c.id) : []),
    ...(after ? g.value.before(after).map((c) => c.id) : []),
  ])
})
const setLine = (l: Laid[]) => tables.set({ ...tables.layout.value, line: l, at: Date.now() })
function lay(c: DeckCard) {
  if (gap.value === null) return
  tables.set(intoLine(tables.layout.value, c.id, gap.value, Date.now()))
  gap.value = null
}
const lift = (i: number) => setLine(line.value.filter((_, k) => k !== i))
const note = (i: number, v: string) =>
  setLine(line.value.map((l, k) => (k === i ? { ...l, note: v } : l)))
// A gap before the first card and after the last too: the story may start before the first
// anchor and go on after the last one.
const gapLabel = computed(() => {
  if (gap.value === null) return ''
  const a = card(line.value[gap.value - 1]?.id ?? '')
  const b = card(line.value[gap.value]?.id ?? '')
  if (a && b) return t('decks.play.spine.between', { a: a.name, b: b.name })
  if (b) return t('decks.play.spine.before', { b: b.name })
  if (a) return t('decks.play.spine.after', { a: a.name })
  return t('decks.play.spine.start')
})

// ------------------------------------------------------------------------------ the interview

const interview = computed(() => table.value.interview ?? { who: '', hand: [] })
const setInterview = (v: { who: string; hand: Laid[] }) =>
  decks.setTable(props.deck.id, { interview: v })
const dealHand = () =>
  setInterview({
    ...interview.value,
    hand: deal(props.edition).map((c) => ({ id: c.id, note: '' })),
  })
const answer = (i: number, v: string) =>
  setInterview({
    ...interview.value,
    hand: interview.value.hand.map((l, k) => (k === i ? { ...l, note: v } : l)),
  })

// ------------------------------------------------------------------------------ the path

const rings = computed(() => ringsOf(props.edition))
const walked = computed(() => new Set(table.value.path ?? []))
const nextOnPath = computed(
  () => rings.value.flatMap((r) => r.cards).find((c) => !walked.value.has(c.id))?.id,
)
function walk(id: string) {
  const s = new Set(walked.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  decks.setTable(props.deck.id, { path: [...s] })
}

// ------------------------------------------------------------------------------ flaw and fix

const flaws = computed(() => flawsOf(props.edition))
const found = computed(() => new Set(table.value.flaws ?? []))
function find(id: string, fix?: string) {
  decks.setTable(props.deck.id, { flaws: [...new Set([...found.value, id])] })
  if (fix) emit('open', fix)
}
const putBack = (id: string) =>
  decks.setTable(props.deck.id, { flaws: [...found.value].filter((x) => x !== id) })

// ------------------------------------------------------------------------------ the diagnosis

const prescriptions = computed(() => prescriptionsOf(props.edition))
const diagnosis = computed(() => table.value.diagnosis ?? { chosen: '', done: [] })
const chosen = computed(() => prescriptions.value.find((p) => p.card.id === diagnosis.value.chosen))
const choose = (id: string) =>
  decks.setTable(props.deck.id, { diagnosis: { chosen: id, done: [] } })
function pass(id: string) {
  const d = new Set(diagnosis.value.done)
  if (d.has(id)) d.delete(id)
  else d.add(id)
  decks.setTable(props.deck.id, { diagnosis: { ...diagnosis.value, done: [...d] } })
}
</script>

<template>
  <div
    class="deck-play"
    :class="{ 'on-table': onTable || practice }"
    :data-play="deck.play"
    data-testid="deck-play"
  >
    <header class="intro">
      <h2>{{ edition.howTo.name }}</h2>
      <ol v-if="edition.howTo.steps.length && !onTable && !practice" class="steps">
        <li v-for="(s, i) in edition.howTo.steps" :key="i">{{ s }}</li>
      </ol>
      <p class="kept">{{ t('decks.play.kept') }}</p>
    </header>

    <!-- The practice: a pile for how the writer feels, one card drawn from it. -->
    <DeckPractice
      v-if="practice"
      :deck="deck"
      :edition="edition"
      :reading="reading ?? null"
      @open="emit('open', $event)"
    />
    <!-- The spine: anchors in place, the gaps filled from what leads on. -->
    <DeckTable
      v-else-if="onTable"
      :deck="deck"
      :edition="edition"
      :reading="reading ?? null"
      @open="emit('open', $event)"
      @flat="onTable = false"
    />
    <section v-else-if="deck.play === 'spine'" class="spine">
      <div class="line" data-testid="spine-line">
        <template v-for="(l, i) in line" :key="`${i}-${l.id}`">
          <button
            type="button"
            class="gap"
            :class="{ on: gap === i }"
            :aria-label="t('decks.play.spine.add')"
            :aria-expanded="gap === i"
            data-testid="spine-gap"
            @click="gap = gap === i ? null : i"
          >
            <Plus :size="16" aria-hidden="true" />
          </button>
          <div class="slot" :class="{ anchor: card(l.id)?.anchor !== undefined }">
            <button type="button" class="face" @click="emit('open', l.id)">
              <DeckFace :file="card(l.id)?.front" :alt="card(l.id)?.name ?? l.id" />
            </button>
            <span class="code">{{ l.id }}</span>
            <input
              :value="l.note"
              class="note"
              :placeholder="t('decks.play.spine.note')"
              :aria-label="t('decks.play.spine.noteFor', { name: card(l.id)?.name ?? l.id })"
              @change="note(i, ($event.target as HTMLInputElement).value)"
            />
            <button
              v-if="card(l.id)?.anchor === undefined"
              type="button"
              class="lift"
              :aria-label="t('decks.play.spine.lift', { name: card(l.id)?.name ?? l.id })"
              @click="lift(i)"
            >
              <X :size="13" aria-hidden="true" />
            </button>
          </div>
        </template>
        <button
          type="button"
          class="gap"
          :class="{ on: gap === line.length }"
          :aria-label="t('decks.play.spine.add')"
          :aria-expanded="gap === line.length"
          data-testid="spine-gap"
          @click="gap = gap === line.length ? null : line.length"
        >
          <Plus :size="16" aria-hidden="true" />
        </button>
      </div>
      <div v-if="gap !== null" class="chooser" data-testid="spine-chooser">
        <p class="sub">{{ gapLabel }}</p>
        <p v-if="!choices.length" class="quiet">{{ t('decks.play.none') }}</p>
        <ul v-else>
          <li v-for="c in choices" :key="c.id">
            <button type="button" class="choice" @click="lay(c)">
              <DeckFace :file="c.front" alt="" class="thumb" />
              <span>
                <b>{{ c.id }}</b> {{ c.name }}
                <small v-if="leads.has(c.id)" class="lead">{{ t('decks.play.spine.leads') }}</small>
              </span>
            </button>
          </li>
        </ul>
      </div>
      <div class="foot">
        <button
          type="button"
          class="quiet"
          @click="confirm('spine', () => setLine(startSpine(edition)))"
        >
          {{ asking === 'spine' ? t('decks.play.sure') : t('decks.play.spine.restart') }}
        </button>
      </div>
    </section>

    <!-- The interview: five questions dealt, answered in the character's voice. -->
    <section v-else-if="deck.play === 'interview'" class="interview">
      <label class="who">
        <span>{{ t('decks.play.interview.who') }}</span>
        <input
          :value="interview.who"
          :placeholder="t('decks.play.interview.whoHint')"
          @change="setInterview({ ...interview, who: ($event.target as HTMLInputElement).value })"
        />
      </label>
      <div class="foot">
        <button
          type="button"
          class="solid"
          data-testid="deal"
          @click="interview.hand.some((h) => h.note) ? confirm('deal', dealHand) : dealHand()"
        >
          {{
            asking === 'deal'
              ? t('decks.play.interview.again')
              : interview.hand.length
                ? t('decks.play.interview.redeal')
                : t('decks.play.interview.deal')
          }}
        </button>
      </div>
      <ol class="hand">
        <li v-for="(h, i) in interview.hand" :key="h.id">
          <button type="button" class="face" @click="emit('open', h.id)">
            <DeckFace :file="card(h.id)?.front" :alt="card(h.id)?.name ?? h.id" />
          </button>
          <label>
            <b>{{ card(h.id)?.name }}</b>
            <textarea
              :value="h.note"
              rows="4"
              :placeholder="
                t('decks.play.interview.answer', {
                  who: interview.who || t('decks.play.interview.them'),
                })
              "
              @change="answer(i, ($event.target as HTMLTextAreaElement).value)"
            />
          </label>
        </li>
      </ol>
    </section>

    <!-- The path: ring after ring, each card walked when it is done. -->
    <section v-else-if="deck.play === 'path'" class="path">
      <div v-for="r in rings" :key="r.id" class="ring">
        <h3>
          {{ r.name }}
          <small>{{
            t('decks.play.path.progress', {
              done: n(r.cards.filter((c) => walked.has(c.id)).length, 'count'),
              of: n(r.cards.length, 'count'),
            })
          }}</small>
        </h3>
        <ul>
          <li
            v-for="c in r.cards"
            :key="c.id"
            :class="{ walked: walked.has(c.id), here: c.id === nextOnPath }"
          >
            <button type="button" class="face" @click="emit('open', c.id)">
              <DeckFace :file="c.front" :alt="c.name" />
            </button>
            <button type="button" class="tick" :aria-pressed="walked.has(c.id)" @click="walk(c.id)">
              <Check :size="13" aria-hidden="true" />
              {{ walked.has(c.id) ? t('decks.play.path.done') : t('decks.play.path.mark') }}
            </button>
          </li>
        </ul>
      </div>
    </section>

    <!-- Flaw and fix: the flaws spread out; a flaw found turns to its fix. -->
    <section v-else-if="deck.play === 'flaw-fix'" class="flaws">
      <ul>
        <li v-for="f in flaws" :key="f.flaw.id" :class="{ found: found.has(f.flaw.id) }">
          <button type="button" class="face" @click="emit('open', f.flaw.id)">
            <DeckFace :file="f.flaw.front" :alt="f.flaw.name" />
          </button>
          <template v-if="found.has(f.flaw.id)">
            <button v-if="f.fix" type="button" class="solid" @click="emit('open', f.fix.id)">
              {{ t('decks.play.flaws.toFix', { name: f.fix.name }) }}
            </button>
            <button type="button" class="quiet" @click="putBack(f.flaw.id)">
              {{ t('decks.play.flaws.putBack') }}
            </button>
          </template>
          <button v-else type="button" class="quiet" @click="find(f.flaw.id, f.fix?.id)">
            {{ t('decks.play.flaws.found') }}
          </button>
        </li>
      </ul>
      <p v-if="!flaws.length" class="sub">{{ t('decks.play.none') }}</p>
    </section>

    <!-- The diagnosis: name what is wrong, then one pass per card. -->
    <section v-else-if="deck.play === 'diagnosis'" class="diagnosis">
      <fieldset class="problems">
        <legend class="t-section-title">{{ t('decks.play.diagnosis.what') }}</legend>
        <label
          v-for="p in prescriptions"
          :key="p.card.id"
          :class="{ on: p.card.id === diagnosis.chosen }"
        >
          <input
            type="radio"
            name="deck-diagnosis"
            :checked="p.card.id === diagnosis.chosen"
            @change="choose(p.card.id)"
          />
          <span>
            <b>{{ p.card.name }}</b>
            <small>{{ p.card.for }}</small>
          </span>
        </label>
        <p v-if="!prescriptions.length" class="sub">{{ t('decks.play.none') }}</p>
      </fieldset>
      <div v-if="chosen" class="passes">
        <button type="button" class="face small" @click="emit('open', chosen.card.id)">
          <DeckFace :file="chosen.card.front" :alt="chosen.card.name" />
        </button>
        <ol>
          <li
            v-for="c in chosen.passes"
            :key="c.id"
            :class="{ walked: diagnosis.done.includes(c.id) }"
          >
            <button
              type="button"
              class="tick"
              :aria-pressed="diagnosis.done.includes(c.id)"
              @click="pass(c.id)"
            >
              <Check :size="13" aria-hidden="true" />
            </button>
            <button type="button" class="go" @click="emit('open', c.id)">
              <b>{{ c.id }}</b> {{ c.name }}
            </button>
          </li>
          <li v-for="id in chosen.unpainted" :key="id" class="later">
            <i18n-t keypath="decks.play.diagnosis.later" tag="span" scope="global">
              <template #code>
                <b>{{ id }}</b>
              </template>
            </i18n-t>
          </li>
        </ol>
      </div>
    </section>
  </div>
</template>

<style scoped>
.deck-play {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
}
.deck-play.on-table {
  flex: 1;
  min-height: 0;
  gap: var(--space-3);
}
.on-table .intro {
  display: flex;
  align-items: baseline;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.on-table .kept {
  margin: 0;
}
.intro h2 {
  margin: 0;
  font: 500 26px/1.15 var(--font-serif);
}
.steps {
  margin: var(--space-2) 0 0;
  padding-left: 1.2em;
  max-width: 62ch;
  font: var(--type-ui-body);
  opacity: 0.85;
}
.kept,
.sub {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  opacity: 0.6;
}
button {
  cursor: pointer;
  color: inherit;
  font: inherit;
}
.face {
  display: block;
  padding: 0;
  border: 0;
  background: none;
  border-radius: 6px;
  transition: transform 200ms var(--ease);
}
.face:hover {
  transform: translateY(-4px);
}
.solid,
.quiet {
  border: 0;
  border-radius: var(--radius-pill);
  padding: 7px 14px;
  font: var(--type-ui-small);
}
.solid {
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  font-weight: 600;
}
.quiet {
  background: color-mix(in srgb, var(--focus-dusk-ink) 12%, transparent);
}
.quiet:hover {
  background: color-mix(in srgb, var(--focus-dusk-ink) 20%, transparent);
}
.foot {
  display: flex;
  gap: var(--space-2);
}
input,
textarea {
  font: var(--type-ui-body);
  color: inherit;
  background: color-mix(in srgb, var(--focus-dusk-ink) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 16%, transparent);
  border-radius: var(--radius-md);
  padding: 6px 9px;
}
input::placeholder,
textarea::placeholder {
  color: color-mix(in srgb, var(--focus-dusk-ink) 50%, transparent);
}
.line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  overflow-x: auto;
  padding: 10px 2px 16px;
}
.slot {
  position: relative;
  flex: none;
  width: 108px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.slot.anchor .face {
  outline: 2px solid color-mix(in srgb, var(--focus-dusk-ink) 55%, transparent);
  outline-offset: 3px;
}
.code {
  font: var(--type-ui-meta);
  font-variant-numeric: tabular-nums;
  opacity: 0.7;
}
.note {
  width: 100%;
  font: var(--type-ui-meta);
  padding: 4px 6px;
}
.lift {
  position: absolute;
  top: -8px;
  right: -8px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
}
.gap {
  flex: none;
  align-self: center;
  margin-top: -40px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px dashed color-mix(in srgb, var(--focus-dusk-ink) 45%, transparent);
  background: none;
  display: grid;
  place-items: center;
  opacity: 0.7;
}
.gap:hover,
.gap.on {
  opacity: 1;
  background: color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
}
.chooser ul,
.flaws ul,
.ring ul {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 6px 14px;
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}
.choice {
  display: grid;
  grid-template-columns: 34px 1fr;
  gap: 10px;
  align-items: center;
  width: 100%;
  padding: 6px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  text-align: left;
  font: var(--type-ui-small);
}
.choice:hover {
  background: color-mix(in srgb, var(--focus-dusk-ink) 12%, transparent);
}
.lead {
  display: inline-block;
  margin-left: 6px;
  font: var(--type-ui-meta);
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--focus-dusk-ink) 18%, transparent);
}
.thumb {
  --deck-radius: 3px;
}
.who {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-width: 420px;
  font: var(--type-ui-small);
}
.hand {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: var(--space-5);
  margin: 0;
  padding: 0;
  list-style: none;
}
.hand li {
  display: grid;
  grid-template-columns: 110px 1fr;
  gap: var(--space-3);
}
.hand label {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.hand textarea {
  resize: vertical;
  min-height: 120px;
}
.ring h3 {
  margin: 0;
  font: 500 19px/1.2 var(--font-serif);
}
.ring h3 small {
  margin-left: 8px;
  font: var(--type-ui-meta);
  opacity: 0.65;
}
.ring ul,
.flaws ul {
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
}
.ring li,
.flaws li {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ring li.walked .face,
.passes li.walked {
  opacity: 0.5;
}
.ring li.here .face {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 3px;
}
.tick {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  border-radius: var(--radius-pill);
  padding: 4px 9px;
  font: var(--type-ui-meta);
  background: color-mix(in srgb, var(--focus-dusk-ink) 10%, transparent);
}
.tick[aria-pressed='true'] {
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
}
.flaws li.found .face {
  outline: 2px solid var(--focus-dusk-ink);
  outline-offset: 3px;
}
.diagnosis {
  display: grid;
  grid-template-columns: minmax(0, 360px) minmax(0, 1fr);
  gap: var(--space-6);
}
.problems {
  border: 0;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.problems legend {
  color: inherit;
  opacity: 0.6;
  margin-bottom: 8px;
}
.problems label {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
  cursor: pointer;
}
.problems label.on,
.problems label:hover {
  background: color-mix(in srgb, var(--focus-dusk-ink) 12%, transparent);
}
.problems small {
  display: block;
  opacity: 0.65;
  font: var(--type-ui-meta);
}
.passes {
  display: grid;
  grid-template-columns: 120px 1fr;
  gap: var(--space-4);
  align-items: start;
}
.passes ol {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.passes li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.passes .go {
  border: 0;
  background: none;
  padding: 4px;
  text-align: left;
  font: var(--type-ui-body);
}
.passes .go:hover {
  text-decoration: underline;
}
.later {
  opacity: 0.5;
  font: var(--type-ui-small);
  padding-left: 34px;
}
@media (max-width: 899px) {
  .diagnosis,
  .passes {
    grid-template-columns: minmax(0, 1fr);
  }
  .passes .face {
    width: 110px;
  }
  .hand li {
    grid-template-columns: 90px 1fr;
  }
}
</style>
