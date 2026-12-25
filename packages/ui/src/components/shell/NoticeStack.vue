<script setup lang="ts">
import { EyeOff, Sparkles, X } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNoticesStore, type Notice, type NoticeIcon } from '../../stores/notices'
import { useUiStore } from '../../stores/ui'
import SealedBox from '../decks/SealedBox.vue'
import SealLights from '../decks/SealLights.vue'
import { aimLights, LIGHT_MS, type SealLight } from '../decks/sealLights'
import { stillMotion } from '../../motion'
import { usePhoneSheetOpen } from '../../composables/phoneSheet'
import TipCard from './TipCard.vue'
import AiMark from '../base/AiMark.vue'

// The notices said to the writer, as paper cards in the window's top right corner, over the
// header's tools, out of the text and away from the chat's composer (2026-11-23). Up to
// three stack, newest on top. Tips keep the bottom right corner. Both corners are fixed to the
// window (`--corner-*`, base.css), never to what is in them: a card is always in the same place,
// whatever is open (2026-11-29: a tip that sat on the composer's top edge felt adrift).
// A tip is a card of its own (TipCard). Folded, it waits in a vermilion ribbon in the window's
// bottom right corner, its foot on the bottom edge, whatever is open (2026-11-29:
// really at the bottom of the screen, over the composer's corner if the chat is open). There it
// clears the seal and leaves the send button all but a sliver.
const { t } = useI18n()
const notices = useNoticesStore()
const ui = useUiStore()

// The ensō turns once as the notice comes in: a rewrite kept (AI spec section 4).
const ICONS: Record<NoticeIcon, typeof X> = {
  model: Sparkles,
  hidden: EyeOff,
  enso: AiMark as unknown as typeof X,
}
// On a phone the open chat or Inbox takes the screen: a tip would sit on it, so tips wait for it
// to close. Other notices still say what they have to.
const sheetUp = usePhoneSheetOpen()
/** The other notices, newest on top: the top right corner reads down from the window's edge. */
const said = computed(() =>
  notices.list.filter((n) => n.look !== 'tip' && n.corner !== 'bottom').reverse(),
)
/**
 * The ones asked for low (a mode change, 2026-11-29), in the bottom right corner, newest at
 * the foot. A tip there waits, folded or not, until they are gone: the two never sit on each other.
 */
const low = computed(() => notices.list.filter((n) => n.look !== 'tip' && n.corner === 'bottom'))
const tips = computed(() =>
  sheetUp.value || low.value.length ? [] : notices.list.filter((n) => n.look === 'tip' && n.tip),
)
const stacks = computed(() => [
  { corner: 'top', list: said.value, testid: 'notices' },
  { corner: 'bottom', list: low.value, testid: 'notices-low' },
])

// A gift notice's seal breaks a moment after it comes in (SealedBox). A checklist line's (`steps`)
// keeps its seal: as on Home's card, the slot just filled sends its light into the seal, which
// takes it with a small swell and says the new count, while the box rises one step to meet it.
const broken = ref<number[]>([])
const risen = ref<number[]>([])
const counted = ref<number[]>([])
const lights = ref<Record<number, SealLight[]>>({})
const planned = new Set<number>()
const add = (list: typeof risen, id: number) => (list.value = [...list.value, id])
function sendLight(id: number) {
  const card = document.querySelector(`[data-notice-id="${id}"]`)
  const from = card?.querySelector('.slots .now')
  const to = card?.querySelector('.gift-box .seal')
  if (card && from && to) lights.value = { ...lights.value, [id]: aimLights(card, [from], to, 0) }
}
watch(
  () => notices.list.filter((n) => n.look === 'gift').map((n) => n.id),
  (ids) => {
    for (const id of ids) {
      if (planned.has(id)) continue
      planned.add(id)
      if (!notices.list.find((n) => n.id === id)?.steps) {
        setTimeout(() => add(broken, id), 700)
        continue
      }
      if (stillMotion()) {
        add(risen, id)
        add(counted, id)
        continue
      }
      // The slot fills as the notice comes in, then its light leaves; the box starts rising a fifth
      // of a second after it is asked, so it meets the light as it lands.
      const leaves = 300
      setTimeout(() => sendLight(id), leaves)
      setTimeout(() => add(risen, id), leaves + LIGHT_MS - 200)
      setTimeout(() => {
        add(counted, id)
        lights.value = Object.fromEntries(
          Object.entries(lights.value).filter(([k]) => Number(k) !== id),
        )
      }, leaves + LIGHT_MS)
    }
  },
  { immediate: true },
)
/** How much of a step notice's box is in colour: a step short until it rises. */
const filled = (n: Notice) =>
  n.steps ? (n.steps.n - (risen.value.includes(n.id) ? 0 : 1)) / n.steps.of : 1
/** What a step notice's seal says: a step short until the light has gone in. */
const sealSays = (n: Notice) =>
  n.steps ? `${n.steps.n - (counted.value.includes(n.id) ? 0 : 1)}/${n.steps.of}` : (n.seal ?? null)

function act(n: Notice, a = n.action) {
  a?.run()
  notices.dismiss(n.id)
}

function tipsOff(n: Notice) {
  n.tip?.off.run()
  notices.dismiss(n.id)
  notices.dropFolded()
}
const showRibbon = () => !!notices.folded && !ui.focus && !sheetUp.value && !low.value.length
</script>

<template>
  <Teleport to="body">
    <div
      v-for="stack in stacks"
      :key="stack.corner"
      class="notice-stack said-stack over-sheet"
      :class="{ low: stack.corner === 'bottom' }"
      aria-live="polite"
      :data-testid="stack.testid"
      @pointerenter="notices.hold(true)"
      @pointerleave="notices.hold(false)"
    >
      <TransitionGroup name="said">
        <div
          v-for="n in stack.list"
          :key="`n-${n.id}`"
          class="notice-card"
          :class="{ 'gift gift-night': n.look === 'gift', took: counted.includes(n.id) }"
          role="status"
          :data-rv="n.colour"
          :data-look="n.look"
          :data-notice-id="n.id"
          data-testid="notice"
        >
          <SealedBox
            v-if="n.look === 'gift'"
            class="gift-box"
            :seal="sealSays(n)"
            :filled="filled(n)"
            :broken="!n.steps && broken.includes(n.id)"
          />
          <span v-else class="mark" aria-hidden="true">
            <component
              :is="ICONS[n.icon]"
              v-if="n.icon"
              :class="{ 'turn-once': n.icon === 'enso' }"
              :size="15"
              :stroke-width="1.8"
            />
            <span v-else class="dot" />
          </span>
          <SealLights v-if="n.steps" :lights="lights[n.id] ?? []" />
          <span v-if="n.look === 'gift'" class="gift-text">
            <span v-if="n.eyebrow" class="eyebrow">{{ n.eyebrow }}</span>
            <span class="text">{{ n.text }}</span>
            <span v-if="n.steps?.cheer" class="cheer" data-testid="notice-cheer">{{
              n.steps.cheer
            }}</span>
            <span v-if="n.steps" class="steps" data-testid="notice-steps">
              <span class="slots" aria-hidden="true">
                <i
                  v-for="i in n.steps.of"
                  :key="i"
                  :class="{ on: i < n.steps.n, now: i === n.steps.n }"
                />
              </span>
              {{ n.steps.left }}
            </span>
            <!-- Its action under the words, as in the checklist's header: the line keeps its room. -->
            <button
              v-if="n.action"
              type="button"
              class="gift-button"
              data-testid="notice-action"
              @click="act(n)"
            >
              {{ n.action.label }}
            </button>
          </span>
          <span v-else class="body">
            <span v-if="n.eyebrow" class="eyebrow">{{ n.eyebrow }}</span>
            <span class="text">{{ n.text }}</span>
            <span v-if="n.action || n.also" class="links">
              <button
                v-if="n.also"
                type="button"
                class="act"
                data-testid="notice-also"
                @click="act(n, n.also)"
              >
                {{ n.also.label }}
              </button>
              <button
                v-if="n.action"
                type="button"
                class="act"
                data-testid="notice-action"
                @click="act(n)"
              >
                {{ n.action.label }}
              </button>
            </span>
          </span>
          <button
            type="button"
            class="close"
            :aria-label="t('states.dismiss')"
            @click="notices.dismiss(n.id)"
          >
            <X :size="12" :stroke-width="2" aria-hidden="true" />
          </button>
          <!-- The time it has left, draining; it waits while the pointer is on the stack. -->
          <span
            v-if="n.look === 'plain' && Number.isFinite(n.ms)"
            class="life"
            :style="{ '--life': `${n.ms}ms` }"
            aria-hidden="true"
          />
        </div>
      </TransitionGroup>
    </div>
    <div
      class="notice-stack tip-stack"
      aria-live="polite"
      data-testid="tips"
      @pointerenter="notices.hold(true)"
      @pointerleave="notices.hold(false)"
    >
      <TransitionGroup name="notice">
        <TipCard
          v-for="n in tips"
          :key="`tip-${n.id}`"
          :notice="n"
          class="tip-notice"
          @act="act(n)"
          @fold="notices.fold(n.id)"
          @off="tipsOff(n)"
        />
      </TransitionGroup>
    </div>
    <Transition name="ribbon">
      <button
        v-if="showRibbon()"
        type="button"
        class="tip-ribbon"
        :aria-label="t('tips.unfold')"
        data-testid="tip-ribbon"
        @click="notices.unfold()"
      >
        <span class="word">{{ t('tips.ribbon') }}</span>
      </button>
    </Transition>
  </Teleport>
</template>

<style scoped>
.notice-stack {
  position: fixed;
  right: var(--corner-right);
  bottom: var(--corner-bottom);
  /* Over the sheet, its drawer and the chat panel; under dialogs. */
  z-index: 35;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  max-width: min(440px, calc(100% - 32px));
  pointer-events: none;
}
/* A phone: the cards take the screen's width, a little in from its edges, rather than a narrow
   column pushed against one side. */
@media (max-width: 699px) {
  .notice-stack {
    left: var(--corner-left);
    max-width: none;
    align-items: stretch;
  }
  .notice-stack .tip-notice {
    width: auto;
  }
}
/* The notices: in the window's top right corner, over the header's tools and the chat's head for
   the few seconds they show. Newest on top. */
.said-stack {
  top: var(--corner-top);
  bottom: auto;
}
/* A mode change: the bottom right corner, where the tips are, rising from the window's edge. */
.said-stack.low {
  top: auto;
  bottom: var(--corner-bottom);
}
.said-stack.low .said-enter-from,
.said-stack.low .said-leave-to {
  transform: translateY(6px);
}
.said-enter-active,
.said-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.said-enter-from,
.said-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
.said-move {
  transition: transform var(--dur-press) var(--ease);
}
/* A notice (1C 2B 3A 4B, 2026-11-23): a tinted mark with what it is about, the subject over
   the sentence, the × only under the pointer, and a line at the foot that drains with its time. */
.notice-card {
  --rv: var(--label-slate);
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  width: 340px;
  min-width: 0;
  max-width: 100%;
  padding: 11px 8px 12px 12px;
  border-radius: var(--radius-md);
  background: var(--lift);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
  pointer-events: auto;
  overflow: hidden;
}
.turn-once {
  animation: turn-once 900ms 120ms cubic-bezier(0.4, 0, 0.2, 1) both;
}
@keyframes turn-once {
  from {
    transform: rotate(-360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .turn-once {
    animation: none;
  }
}
.mark {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--rv) 14%, transparent);
  color: var(--rv);
}
.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rv);
}
.body {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  min-height: 30px;
  justify-content: center;
}
.body .eyebrow {
  font: var(--type-ui-caption);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--rv);
}
.text {
  min-width: 0;
}
.links {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-top: 4px;
}
.act {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, var(--ink-faint) 45%, transparent);
  text-underline-offset: 3px;
  white-space: nowrap;
  cursor: pointer;
}
.act:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.close {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  margin-top: -3px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--dur-press) var(--ease);
}
.notice-card:hover .close,
.notice-card:focus-within .close {
  opacity: 1;
}
/* No pointer to rest on it (a phone): the × stays. */
@media (hover: none) {
  .close {
    opacity: 1;
  }
}
.close:hover {
  background: var(--hover);
  color: var(--ink);
}
.act:focus-visible,
.close:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.life {
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: 0;
  height: 2px;
  border-radius: 2px;
  background: var(--rv);
  opacity: 0.5;
  transform-origin: left;
  animation: life var(--life) linear both;
}
.said-stack:hover .life {
  animation-play-state: paused;
}
@keyframes life {
  to {
    transform: scaleX(0);
  }
}
@media (prefers-reduced-motion: reduce) {
  .life {
    display: none;
  }
}
/* The welcome gift's notice: the checklist header's night, the box and its seal, a cream action. */
.notice-card.gift {
  width: auto;
  overflow: visible;
  --glow-at: 30px 50%;
  --glow-size: 70px;
  align-items: flex-start;
  gap: 14px;
  padding: 10px 8px 12px 14px;
  background: var(--gift-night);
  color: var(--on-night);
  box-shadow:
    0 0 0 1px rgb(0 0 0 / 0.2),
    var(--shadow-float);
}
.notice-card.gift .close {
  margin-top: -2px;
}
.gift-box {
  --seal: 22px;
  flex: none;
  width: 44px;
  margin-top: 2px;
  filter: drop-shadow(0 3px 5px rgb(0 0 0 / 0.4));
}
.gift-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  gap: 1px;
  min-width: 0;
}
/* As on every card: the filled button last, on the right. */
.gift-text .gift-button {
  align-self: flex-end;
  margin-top: 8px;
}
.gift .eyebrow {
  white-space: nowrap;
  font: var(--type-ui-caption);
  font-size: 11px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--on-night-muted);
}
.gift .text {
  font: 500 17px/22px var(--font-serif);
  color: var(--on-night);
}
.gift .close {
  color: var(--on-night-muted);
}
/* A checklist line done: the seven slots, as in the checklist's header, the one just done filling. */
.gift .steps {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  font: var(--type-ui-meta);
  color: var(--on-night-muted);
}
.gift .slots {
  display: flex;
  gap: 3px;
}
.gift .slots i {
  width: 7px;
  height: 10px;
  border-radius: 1.5px;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--on-gift-night) 40%, transparent);
}
.gift .slots i.on,
.gift .slots i.now {
  background: var(--gift-cream);
  box-shadow: none;
}
.gift .slots i.now {
  animation: slot-fill 0.35s var(--ease-out) 0.05s both;
}
/* What the writer just did, under the line: it comes up as the step's light goes in. */
.gift .cheer {
  margin-top: 2px;
  font: italic 400 14px/19px var(--font-serif);
  color: var(--on-night-muted);
  text-wrap: pretty;
  opacity: 0;
  transition: opacity 0.4s;
}
.gift.took .cheer {
  opacity: 1;
}
/* The step's light gone in: the seal takes it with a small swell. */
.gift.took .gift-box :deep(.disc) {
  animation: take 0.45s ease-out;
}
@keyframes take {
  40% {
    transform: scale(1.14);
  }
}
@keyframes slot-fill {
  from {
    background: transparent;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--on-gift-night) 40%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .gift .slots i.now,
  .gift.took .gift-box :deep(.disc) {
    animation: none;
  }
}
.gift .close:hover {
  background: rgb(255 255 255 / 0.1);
  color: var(--on-night);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
.notice-enter-active,
.notice-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.notice-enter-from,
.notice-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
.notice-move {
  transition: transform var(--dur-press) var(--ease);
}
/* A tip unfolds from the corner, where its ribbon is. */
.tip-notice.notice-enter-active {
  transform-origin: 85% 100%;
  transition:
    opacity 0.3s var(--ease),
    transform 0.45s var(--ease-out);
}
.tip-notice.notice-enter-from {
  opacity: 0;
  transform: translateY(24px) scale(0.6);
}
.tip-notice.notice-leave-active {
  transform-origin: 85% 100%;
}
.tip-notice.notice-leave-to {
  transform: translateY(16px) scale(0.6);
}

/* The folded tip: a bookmark ribbon, its notch at the top, standing on the window's bottom edge in
   its corner, in line with the sheet's right edge rather than the screen's (2026-11-29).
   Over the composer's corner too: above the chat panel. */
.tip-ribbon {
  position: fixed;
  right: calc(6px + env(safe-area-inset-right, 0px));
  bottom: env(safe-area-inset-bottom, 0px);
  z-index: 35;
  display: grid;
  justify-items: center;
  align-content: start;
  gap: 3px;
  width: 26px;
  height: 46px;
  padding: 11px 0 0;
  border: 0;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--vermilion) 86%, white),
    var(--vermilion)
  );
  clip-path: polygon(0 0, 50% 9px, 100% 0, 100% 100%, 0 100%);
  color: var(--on-vermilion);
  cursor: pointer;
  transition: height var(--dur-press) var(--ease);
}
.tip-ribbon:hover {
  height: 52px;
}
.tip-ribbon:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.tip-ribbon .word {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font: 600 8px/1 var(--font-sans);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  opacity: 0.85;
}
.ribbon-enter-active,
.ribbon-leave-active {
  transition:
    clip-path 0.4s var(--ease-out),
    opacity 0.2s var(--ease);
}
.ribbon-enter-from,
.ribbon-leave-to {
  clip-path: polygon(0 100%, 50% 100%, 100% 100%, 100% 100%, 0 100%);
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .notice-enter-active,
  .notice-leave-active,
  .notice-move,
  .said-enter-active,
  .said-leave-active,
  .said-move,
  .tip-ribbon,
  .ribbon-enter-active,
  .ribbon-leave-active {
    transition: none;
  }
}
</style>
