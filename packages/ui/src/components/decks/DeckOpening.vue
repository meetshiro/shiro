<script setup lang="ts">
import { courseMinutes, type CourseListing, type DeckEdition } from '@shiro/core'
import { Play } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { stillMotion } from '../../motion'
import { useCoursesStore } from '../../stores/courses'
import { useDecksStore } from '../../stores/decks'

// A deck's first opening (docs/decks.md): the box comes forward, the lid lifts, and the patron
// card and the how-to-play card are waiting in the tray, as in the real box. Once only, under
// two seconds; a click or a key skips it, and reduced motion goes straight to the cards.
// When a course comes with the deck (docs/courses.md), a ticket then slides out of the box with
// it, and waits: Watch lesson 1 plays it, a click anywhere else goes on to the cards. Reduced
// motion shows the ticket still.
// A deck just added with the code from its box (`arrived`) comes forward face down instead, its back
// in the deck's ink with its numeral, and turns over once in the air, a glint crossing its face as
// it lands; then the lid lifts as always.
const props = defineProps<{
  edition: DeckEdition
  course?: CourseListing | null
  arrived?: boolean
  numeral?: string
}>()
const emit = defineEmits<{ done: []; watch: [] }>()
const { t } = useI18n()
const decks = useDecksStore()
const courses = useCoursesStore()

const ticket = computed(() => {
  const l = props.course
  if (!l?.held) return null
  const e = courses.edition(l.course)
  return { e, minutes: courseMinutes(e) }
})
const showTicket = ref(false)
const ticketEl = ref<HTMLElement>()
const watchEl = ref<HTMLButtonElement>()
async function slideTicket() {
  showTicket.value = true
  await nextTick()
  watchEl.value?.focus({ preventScroll: true })
  if (stillMotion() || !ticketEl.value?.animate) return
  anims.push(
    ticketEl.value.animate(
      [
        { transform: 'translateY(60%) scale(.9)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
    ),
  )
}

const box = ref<HTMLElement>()
const turn = ref<HTMLElement>()
const spin = ref<HTMLElement>()
const glint = ref<HTMLElement>()
const lid = ref<HTMLElement>()
const veil = ref<HTMLElement>()
let anims: Animation[] = []
let finished = false
function finish() {
  if (finished) return
  finished = true
  anims.forEach((a) => a.cancel())
  emit('done')
}
/** The lid is off: the ticket waits when there is one, else the cards come. */
function lifted() {
  if (!ticket.value) return finish()
  if (!showTicket.value) void slideTicket()
}
/** A click or a key: skips the opening, or past the ticket, to the cards. */
function skip(e: Event) {
  if ((e.target as HTMLElement | null)?.closest('.ticket')) return
  if (e instanceof KeyboardEvent && e.key === 'Tab') return
  if (ticket.value && !showTicket.value) {
    anims.forEach((a) => a.finish())
    return lifted()
  }
  finish()
}
function toWatch() {
  finished = true
  anims.forEach((a) => a.cancel())
  emit('watch')
}

onMounted(async () => {
  if (stillMotion() || !box.value?.animate) return lifted()
  // Wait for the box face, briefly, so the lid does not lift off an empty box.
  await Promise.race([decks.file(props.edition.box), new Promise((r) => setTimeout(r, 600))])
  if (finished || !box.value || !turn.value || !spin.value || !lid.value || !veil.value) return
  const ease = 'cubic-bezier(.2,.7,.2,1)'
  // Just added: face down, then over once in the air, the lid lifting as it lands.
  const over = props.arrived && !!glint.value
  const lidAt = over ? 700 : 520
  anims = [
    // It fades in around the turn, not on it: a fading element would flatten its two faces.
    ...(over
      ? [
          turn.value.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 180,
            fill: 'forwards',
          }),
        ]
      : []),
    over
      ? spin.value.animate(
          [
            { transform: 'translateY(40px) scale(.6) rotateY(180deg)' },
            { transform: 'translateY(-16px) scale(1.04) rotateY(320deg)', offset: 0.6 },
            { transform: 'translateY(0) scale(1) rotateY(360deg)' },
          ],
          { duration: 820, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'forwards' },
        )
      : box.value.animate(
          [
            { transform: 'translateY(30px) scale(.6) rotateY(18deg)', opacity: 0 },
            { transform: 'none', opacity: 1 },
          ],
          { duration: 480, easing: ease, fill: 'forwards' },
        ),
    ...(over
      ? [
          glint.value!.animate(
            [{ transform: 'translateX(-80%)' }, { transform: 'translateX(80%)' }],
            {
              duration: 600,
              delay: 560,
              easing: 'ease-in-out',
              fill: 'forwards',
            },
          ),
        ]
      : []),
    lid.value.animate(
      [
        { transform: 'none', opacity: 1, offset: 0 },
        { transform: 'translateY(-14px)', offset: 0.3 },
        { transform: 'translate(-6px,-68%) rotate(-3deg)', opacity: 1, offset: 0.72 },
        { transform: 'translate(-130%,-60%) rotate(-8deg) scale(.6)', opacity: 0, offset: 1 },
      ],
      { duration: 1000, delay: lidAt, easing: 'cubic-bezier(.45,0,.2,1)', fill: 'forwards' },
    ),
    // With a ticket to give, the night stays: the ticket waits on it.
    ...(ticket.value
      ? []
      : [
          veil.value.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 300,
            delay: lidAt + 1130,
            fill: 'forwards',
          }),
        ]),
  ]
  anims.at(-1)!.onfinish = lifted
})
onBeforeUnmount(() => anims.forEach((a) => a.cancel()))
</script>

<template>
  <div
    ref="veil"
    class="deck-opening"
    role="button"
    tabindex="0"
    :aria-label="t('decks.opening.skip')"
    data-testid="deck-opening"
    :class="{ waiting: showTicket }"
    @click="skip"
    @keydown="skip"
  >
    <div ref="turn" class="turn" :class="{ arrived }">
      <div ref="spin" class="spin">
        <div ref="box" class="box">
          <div class="tray">
            <img
              v-if="decks.url(edition.howCard.front)"
              class="card under"
              :src="decks.url(edition.howCard.front)!"
              alt=""
            />
            <img
              v-if="decks.url(edition.patronCard.front)"
              class="card"
              :src="decks.url(edition.patronCard.front)!"
              alt=""
            />
          </div>
          <div ref="lid" class="lid">
            <img v-if="decks.url(edition.box)" :src="decks.url(edition.box)!" alt="" />
            <span v-if="arrived" class="glint"><i ref="glint" /></span>
          </div>
        </div>
        <!-- Its back, for a deck that turns over as it arrives. -->
        <div v-if="arrived" class="back" data-testid="deck-opening-back">
          <span v-if="numeral">{{ numeral }}</span>
        </div>
      </div>
    </div>
    <div
      v-if="ticket && showTicket"
      ref="ticketEl"
      class="ticket"
      role="group"
      :aria-label="t('decks.opening.ticket')"
      data-testid="deck-ticket"
    >
      <span class="kicker">{{ t('decks.opening.ticket') }}</span>
      <b>{{ ticket.e.title }}</b>
      <span class="sub">{{
        t(
          'decks.opening.ticketLine',
          { n: ticket.e.lessons.length, minutes: ticket.minutes, name: ticket.e.patron.name },
          ticket.e.lessons.length,
        )
      }}</span>
      <div class="row">
        <button
          ref="watchEl"
          type="button"
          class="watch"
          data-testid="ticket-watch"
          @click="toWatch"
        >
          <Play :size="13" aria-hidden="true" />
          {{ t('decks.opening.watch') }}
        </button>
        <button type="button" class="later" @click="finish">
          {{ t('decks.opening.later') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.deck-opening {
  position: absolute;
  inset: 0;
  z-index: 50;
  display: grid;
  place-items: center;
  background:
    radial-gradient(
      120% 80% at 70% 0%,
      color-mix(in srgb, var(--deck-glow) 55%, transparent),
      transparent 60%
    ),
    var(--deck-night);
  cursor: pointer;
  outline: none;
}
.deck-opening.waiting {
  grid-template-rows: auto auto;
  align-content: center;
  gap: 28px;
}
/* The ticket that comes out of the box with the course: cream stock, notched at both ends. */
.ticket {
  position: relative;
  z-index: 1;
  width: min(360px, calc(100 * var(--vw) - 48px));
  display: grid;
  gap: 6px;
  padding: 18px 22px;
  border-radius: 10px;
  color: var(--deck-deep);
  background: var(--focus-dusk-ink);
  box-shadow: 0 24px 60px -18px var(--focus-dusk-veil);
  cursor: default;
  -webkit-mask:
    radial-gradient(circle 9px at 0 50%, transparent 98%, black) left / 51% 100% no-repeat,
    radial-gradient(circle 9px at 100% 50%, transparent 98%, black) right / 51% 100% no-repeat;
  mask:
    radial-gradient(circle 9px at 0 50%, transparent 98%, black) left / 51% 100% no-repeat,
    radial-gradient(circle 9px at 100% 50%, transparent 98%, black) right / 51% 100% no-repeat;
}
.ticket .kicker {
  font: var(--type-ui-label);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.65;
}
.ticket b {
  font: 500 21px/1.2 var(--font-serif);
}
.ticket .sub {
  font: var(--type-ui-small);
  opacity: 0.75;
}
.ticket .row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.ticket button {
  border: 0;
  border-radius: var(--radius-pill);
  padding: 7px 14px;
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.ticket .watch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--focus-dusk-ink);
  background: var(--deck-deep);
}
.ticket .later {
  color: var(--deck-deep);
  background: transparent;
}
.ticket button:focus-visible {
  outline: 2px solid var(--deck-deep);
  outline-offset: 2px;
}
.turn,
.spin {
  position: relative;
}
/* Turning over: the box and its back are the two faces of one thing in 3D, hidden until it
   comes forward. */
.turn.arrived {
  perspective: 900px;
  opacity: 0;
}
.arrived .spin {
  transform-style: preserve-3d;
}
.arrived .box,
.arrived .tray,
.arrived .lid,
.back {
  backface-visibility: hidden;
}
.box {
  position: relative;
  width: min(240px, 44 * var(--vw));
  aspect-ratio: 70 / 120;
}
.back {
  position: absolute;
  inset: -4px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  transform: rotateY(180deg);
  background: radial-gradient(
    circle at 50% 42%,
    color-mix(in srgb, var(--deck-glow) 35%, var(--deck-ink)),
    var(--deck-ink) 60%,
    var(--deck-night)
  );
  box-shadow:
    inset 0 0 0 10px var(--deck-night),
    inset 0 0 0 11px color-mix(in srgb, var(--focus-dusk-ink) 40%, transparent),
    0 30px 60px -18px var(--focus-dusk-veil);
  color: var(--focus-dusk-ink);
  font: 500 40px/1 var(--font-serif);
}
.back span {
  display: grid;
  place-items: center;
  width: 2.4em;
  height: 2.4em;
  margin-top: -16%;
  border-radius: 50%;
  border: 1.5px solid color-mix(in srgb, var(--focus-dusk-ink) 70%, transparent);
  box-shadow:
    0 0 0 8px var(--deck-ink),
    0 0 0 9px color-mix(in srgb, var(--focus-dusk-ink) 30%, transparent);
}
/* The light that crosses the face as it lands. */
.glint {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.glint i {
  position: absolute;
  inset: -10% -60%;
  background: linear-gradient(105deg, transparent 42%, rgb(255 255 255 / 0.5) 50%, transparent 58%);
  transform: translateX(-80%);
}
.tray {
  position: absolute;
  inset: 0;
  border-radius: 6px;
  background: var(--deck-deep);
  box-shadow:
    inset 0 0 0 8px var(--deck-ink),
    inset 0 0 40px var(--focus-dusk-veil),
    0 30px 60px -20px var(--focus-dusk-veil);
}
.card {
  position: absolute;
  inset: 14px;
  width: calc(100% - 28px);
  height: calc(100% - 28px);
  object-fit: cover;
  border-radius: 5px;
}
.card.under {
  transform: translate(5px, 4px) rotate(1.4deg);
}
.lid {
  position: absolute;
  inset: -4px;
  border-radius: 6px;
  overflow: hidden;
  background: var(--deck-ink);
  box-shadow: 0 30px 60px -18px var(--focus-dusk-veil);
}
.lid img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
