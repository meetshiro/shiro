<script setup lang="ts">
import { FREE_ALLOWANCE, hasHostedAi } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAttentionClaim } from '../../stores/attention'
import { useUpdatesStore } from '../../stores/updates'
import ConfirmEmail from '../settings/ConfirmEmail.vue'
import LetterPond from './LetterPond.vue'

// An account created with a password works at once; its address is confirmed afterwards. This is
// where: a card in the page's bottom left corner, like the one that offers a new version
// (UpdateCard), with the six boxes for the code Shiro emailed. It never stands in the way of the
// writing and never takes the focus. Later puts it off for a day, across restarts; Profile says
// the address is not confirmed and opens the same boxes in a dialog meanwhile. One card at a
// time in that corner: a new version is said first, and this comes back once the app has taken it.
const props = defineProps<{
  /** Something that must come first is on screen (the first run's questions). */
  blocked?: boolean
}>()

const { t, n } = useI18n()
const account = useAccountStore()
const ai = useAiStore()
/**
 * For a writer with AI on, what confirming opens (pick 2B): the free allowance, when the address
 * is all it waits for. Never on a plan with AI of its own, nor with AI off.
 */
const opens = computed(() => {
  const a = account.account
  return (
    !!a &&
    !ai.off &&
    a.onboarding?.ai !== false &&
    !hasHostedAi(a.plan) &&
    a.freeAiWhy === 'unconfirmed' &&
    !account.addressTaken
  )
})
const updates = useUpdatesStore()
const route = useRoute()

const visible = computed(
  () =>
    account.unconfirmed &&
    !account.confirmLater &&
    !props.blocked &&
    !updates.visible &&
    route.name !== 'sign-in',
)
useAttentionClaim('confirm-email', 'needed', visible)
</script>

<template>
  <Transition name="confirm">
    <section
      v-if="visible"
      class="confirm"
      aria-labelledby="confirm-email-title"
      data-testid="confirm-email-card"
    >
      <LetterPond />
      <div class="words">
        <b id="confirm-email-title">{{ t('settings.account.confirmEmail.title') }}</b>
        <p>
          {{
            t(`settings.account.confirmEmail.${account.addressTaken ? 'cardTaken' : 'body'}`, {
              email: account.account?.email,
            })
          }}
        </p>
        <span v-if="opens" class="opens" data-testid="confirm-email-opens">{{
          t('credit.confirm.chip', { n: n(FREE_ALLOWANCE) })
        }}</span>
      </div>
      <!-- Someone else proved the address: which one this account is to have is asked in the dialog. -->
      <div v-if="account.addressTaken" class="taken">
        <button
          v-if="!account.mustConfirm"
          type="button"
          class="later"
          data-testid="confirm-email-later"
          @click="account.confirmLater = true"
        >
          {{ t('settings.account.confirmEmail.later') }}
        </button>
        <button
          type="button"
          class="action"
          data-testid="confirm-email-fix"
          @click="account.confirmOpen = true"
        >
          {{ t('settings.account.confirmEmail.fix') }}
        </button>
      </div>
      <ConfirmEmail v-else card>
        <button
          v-if="!account.mustConfirm"
          type="button"
          class="later"
          data-testid="confirm-email-later"
          @click="account.confirmLater = true"
        >
          {{ t('settings.account.confirmEmail.later') }}
        </button>
      </ConfirmEmail>
    </section>
  </Transition>
</template>

<style scoped>
/* What confirming opens, for a writer with AI on: a quiet chip under the words. */
.opens {
  display: inline-flex;
  align-self: flex-start;
  margin-top: 8px;
  padding: 3px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ai, var(--accent)) 14%, transparent);
  color: var(--ai, var(--accent));
  font: var(--type-ui-small);
  font-size: 12.5px;
}
/* The window's bottom left corner (--corner-left, base.css), as the update card. */
/* A painted band across the top, as the update card's pond and the What's new pictures. */
.confirm {
  position: fixed;
  left: var(--corner-left);
  bottom: var(--corner-bottom);
  z-index: 38;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: min(330px, calc(100 * var(--vw) - 32px));
  padding: 0 16px 14px;
  overflow: hidden;
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow:
    0 0 0 1px var(--edge),
    var(--shadow-float);
  color: var(--ink);
}
.words,
.taken,
.confirm :deep(.confirm-email) {
  position: relative;
}
.confirm :deep(.confirm-email) {
  flex: 1;
}
.confirm :deep(.confirm-email .foot) {
  margin-top: auto;
}
.confirm :deep(.letter-pond) {
  position: relative;
  flex: none;
  width: calc(100% + 32px);
  height: 112px;
  margin: 0 -16px;
}
b {
  display: block;
  font: var(--type-ui-body-strong);
}
p {
  margin: 6px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.taken {
  margin-top: auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  font: var(--type-ui-meta);
}
.later {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink-muted);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
  text-underline-offset: 3px;
  cursor: pointer;
}
.later:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.later:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.confirm-enter-active,
.confirm-leave-active {
  transition:
    opacity var(--dur-press) var(--ease),
    transform var(--dur-press) var(--ease);
}
.confirm-enter-from,
.confirm-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
@media (prefers-reduced-motion: reduce) {
  .confirm-enter-active,
  .confirm-leave-active {
    transition: none;
  }
}
</style>
