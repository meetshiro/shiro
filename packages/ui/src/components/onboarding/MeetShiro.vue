<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { MessagesSquare, ScanEye, SquarePen, Mail } from 'lucide-vue-next'
import { FREE_ALLOWANCE } from '@shiro/core'
import CreditPond from '../shell/CreditPond.vue'

/**
 * The first run's "Meet Shiro" step (picks 1B 2A 3B 4C 5A, docs: thread "Brainstorm a better Meet
 * Shiro screen"): on the left a small Ask Shiro chat that plays its three uses in turn (ask about
 * the page, spot what doesn't add up, edit change by change) with the line under it naming the
 * one playing; on the right the free allowance as a coupon, a ticket with a tear-off stub, the
 * heron's pond filling as the month's credits count up, and what they are enough for. `sealed` while the email waits to be
 * confirmed: the pond stays dry and the stub says it opens on confirming.
 */
const props = defineProps<{ sealed?: boolean; email?: string }>()
const { t, n } = useI18n()

const KEYS = ['ask', 'check', 'review'] as const
const ICONS = [MessagesSquare, ScanEye, SquarePen]
const TABS = ['tabAsk', 'tabCheck', 'tabReview'] as const

// One clock drives the demo: each use plays for SCENE ms, its question typed, Shiro's dots, then
// the answer.
const SCENE = 4800
const still =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const clock = ref(still ? SCENE - 1 : 0)
let raf = 0
let start = 0
onMounted(() => {
  if (still) return
  start = performance.now()
  const tick = (now: number) => {
    clock.value = now - start
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))

const scene = computed(() => (still ? 0 : Math.floor(clock.value / SCENE) % 3))
const local = computed(() => (still ? SCENE - 1 : clock.value % SCENE))
const typed = (s: string, from: number, ms: number) =>
  s.slice(0, Math.max(0, Math.min(s.length, Math.floor((local.value - from) / ms))))

const ASKED = ['asked', 'checkAsked', 'reviewAsked'] as const
const asked = computed(() => t(`onboarding.gift.${ASKED[scene.value] ?? 'asked'}`))
const askedEnd = computed(() => 250 + asked.value.length * 28)
const answerAt = computed(() => askedEnd.value + 800)
const thinking = computed(() => local.value > askedEnd.value + 300 && local.value < answerAt.value)
const answer = computed(() =>
  t(scene.value === 0 ? 'onboarding.gift.answer' : 'onboarding.gift.checkAnswer'),
)
const answered = computed(() => local.value >= answerAt.value)
const answerShown = computed(() => (answered.value ? typed(answer.value, answerAt.value, 15) : ''))
const noteShown = computed(
  () => answered.value && local.value > answerAt.value + answer.value.length * 15 + 200,
)
// The edit: the cut shown struck through, then Keep pressed and the cut gone.
const pressed = computed(() => local.value > SCENE - 1400)
const kept = computed(() => local.value > SCENE - 1100)

// The coupon: the pond fills as the credits count up, once, when the step opens.
const fill = computed(() => {
  if (props.sealed) return 0
  if (still) return 1
  const x = Math.min(1, Math.max(0, (clock.value - 400) / 1800))
  return 1 - Math.pow(1 - x, 3)
})
const count = computed(() =>
  props.sealed ? FREE_ALLOWANCE : Math.round(FREE_ALLOWANCE * fill.value),
)
</script>

<template>
  <div class="meet" :class="{ sealed }" data-testid="first-run-gift">
    <div class="demo">
      <div class="chat" aria-hidden="true">
        <div class="tabs">
          <span v-for="(k, i) in KEYS" :key="k" class="tab" :class="{ on: i === scene }">
            <component :is="ICONS[i]" :size="13" />{{ t(`onboarding.gift.${TABS[i]}`) }}
          </span>
        </div>
        <span class="sees">{{ t('onboarding.gift.sees') }}</span>
        <p class="asked">{{ typed(asked, 250, 28) }}</p>
        <div class="answer">
          <span v-if="thinking" class="dots"><i /><i /><i /></span>
          <template v-else-if="answered && scene === 2">
            <p class="diff">
              {{ t('onboarding.gift.reviewBefore') }}
              <del v-if="!kept">{{ t('onboarding.gift.reviewCut') }}</del>
              <ins>{{ t('onboarding.gift.reviewNew') }}</ins>
            </p>
            <span class="keep">
              <span :class="{ pressed }">{{ t('onboarding.gift.keep') }}</span>
              <span>{{ t('onboarding.gift.drop') }}</span>
            </span>
          </template>
          <p v-else>{{ answerShown }}</p>
        </div>
        <span v-if="scene !== 2" class="note" :class="{ on: noteShown }">{{
          t(scene === 0 ? 'onboarding.gift.note' : 'onboarding.gift.checkNote')
        }}</span>
        <span class="box">{{ t('onboarding.gift.box') }}<i /></span>
      </div>
      <p class="caption" aria-hidden="true">
        <b>{{ t(`onboarding.gift.${KEYS[scene]}`) }}.</b>
        {{ t(`onboarding.gift.${KEYS[scene]}Hint`) }}
      </p>
      <ul class="sr-only">
        <li v-for="k in KEYS" :key="k">
          {{ t(`onboarding.gift.${k}`) }}. {{ t(`onboarding.gift.${k}Hint`) }}
        </li>
      </ul>
    </div>

    <!-- The coupon: notches on both sides, a dotted tear line, the stub under it. -->
    <div class="ticket" data-testid="first-run-gift-free">
      <div class="coupon">
        <div class="face">
          <div class="pond"><CreditPond :level="fill" mood="dawn" /></div>
          <span class="kick">{{ t('onboarding.gift.kick') }}</span>
          <span class="big">{{ t('onboarding.gift.big', { n: n(count) }) }}</span>
          <span class="per">{{ t('onboarding.gift.per') }}</span>
        </div>
        <div class="stub">
          <p v-if="sealed" class="lock">
            <Mail :size="15" aria-hidden="true" />
            <span
              >{{ t('onboarding.gift.sealed') }}
              <span v-if="email" class="to">{{
                t('onboarding.gift.sealedTo', { email })
              }}</span></span
            >
          </p>
          <p v-else class="line">{{ t('onboarding.gift.line') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.meet {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 228px);
  gap: var(--space-4);
  width: 100%;
  text-align: left;
}
.demo {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.chat {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 9px;
  min-height: 270px;
  padding: 12px 14px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-card);
}
.tabs {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: 999px;
  color: var(--ink-faint);
  font: var(--type-ui-small);
  font-size: 12px;
  transition:
    background 0.3s,
    color 0.3s;
}
.tab.on {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
  color: var(--ink);
  font-weight: 600;
}
.sees {
  color: var(--ink-faint);
  font: var(--type-ui-small);
  font-size: 12px;
}
.chat p {
  margin: 0;
  font: var(--type-ui-small);
}
.asked {
  align-self: flex-end;
  max-width: 85%;
  min-height: 30px;
  padding: 6px 10px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}
.answer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 40px;
  color: var(--ink);
}
.dots {
  display: inline-flex;
  gap: 4px;
  padding: 6px 0;
}
.dots i {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink-faint);
  animation: meet-dot 1s ease-in-out infinite;
}
.dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes meet-dot {
  50% {
    opacity: 0.3;
  }
}
.chat .diff {
  font-family: var(--font-serif, Georgia, serif);
  font-size: 15px;
  line-height: 1.45;
}
.diff del {
  color: var(--danger);
  text-decoration-thickness: 1px;
}
.diff ins {
  padding: 0 2px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--success) 14%, transparent);
  color: var(--ink);
  text-decoration: none;
}
.keep {
  display: flex;
  gap: 6px;
}
.keep span {
  padding: 3px 10px;
  border-radius: 7px;
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink-muted);
  font: var(--type-ui-small);
  font-size: 12px;
}
.keep span.pressed {
  background: var(--ink);
  box-shadow: none;
  color: var(--sheet);
}
.note {
  align-self: flex-start;
  padding: 3px 10px;
  border-radius: 999px;
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink-muted);
  font: var(--type-ui-small);
  font-size: 12px;
  opacity: 0;
  transition: opacity 0.3s;
}
.note.on {
  opacity: 1;
}
.box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
  padding: 7px 7px 7px 12px;
  border-radius: 14px;
  box-shadow: inset 0 0 0 1px var(--edge);
  color: var(--ink-faint);
  font: var(--type-ui-small);
  font-size: 12.5px;
}
.box i {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--ink);
}
.caption {
  min-height: 2.9em;
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-small);
}
.caption b {
  color: var(--ink);
  font-weight: 600;
}

/* The coupon: a ticket whose notches are bitten out of both sides at the tear line. Its edge
   and shadow are drawn by the wrapper, as the mask would cut them off the ticket itself. */
.ticket {
  display: grid;
  filter: drop-shadow(0 0 0.6px color-mix(in srgb, var(--ink) 30%, transparent))
    drop-shadow(0 2px 6px rgb(0 0 0 / 6%));
}
.coupon {
  --tear: 62%;
  --notch: 10px;
  display: grid;
  grid-template-rows: var(--tear) 1fr;
  border-radius: 14px;
  background: var(--sheet);
  mask:
    radial-gradient(circle var(--notch) at 0 var(--tear), transparent 98%, black) left / 51% 100%
      no-repeat,
    radial-gradient(circle var(--notch) at 100% var(--tear), transparent 98%, black) right / 51%
      100% no-repeat;
}
.sealed .coupon {
  --tear: 62%;
}
.face {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-height: 0;
  padding: 10px 10px 12px;
}
.pond {
  flex: 1;
  min-height: 84px;
  margin-bottom: 9px;
  overflow: hidden;
  border-radius: 9px;
}
.face > span {
  padding: 0 6px;
}
.kick {
  color: var(--vermilion);
  font: var(--type-ui-small);
  font-size: 12px;
  font-weight: 600;
}
.big {
  color: var(--ink);
  font-family: var(--font-serif, Georgia, serif);
  font-size: 28px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
  text-wrap: balance;
}
.sealed .big {
  color: var(--ink-muted);
}
.per {
  color: var(--ink);
  font: var(--type-ui-small);
}
.stub {
  display: flex;
  align-items: center;
  padding: 10px 16px 12px;
  position: relative;
}
.stub::before {
  position: absolute;
  top: 0;
  right: 16px;
  left: 16px;
  border-top: 1.5px dashed var(--edge);
  content: '';
}
.stub p {
  margin: 0;
  font: var(--type-ui-small);
}
.line {
  color: var(--ink-muted);
}
.lock {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  color: var(--ink);
}
.lock svg {
  flex: none;
  margin-top: 2px;
}
.lock .to {
  display: block;
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .meet {
    grid-template-columns: 1fr;
  }
  .chat {
    min-height: 236px;
  }
  .coupon {
    --tear: 62%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .dots i {
    animation: none;
  }
}
</style>
