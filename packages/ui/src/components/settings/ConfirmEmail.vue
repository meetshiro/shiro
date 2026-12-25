<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import { useNoticesStore } from '../../stores/notices'
import CodeInput from '../base/CodeInput.vue'
import { useBackend } from '../../backend/types'
import { mailInbox } from './mailInbox'
import { useFooterFit } from '../../composables/footerFit'

// Confirming the address of an account created with a password, as the sign-in waits for its
// email: the link first (clicking it in the email confirms, and this follows by itself), and the
// code folded under one line until asked for, for an email read on another device. A fresh email
// when asked. The account works meanwhile, so this never takes the focus by itself and never
// stands in the way: it sits on the card in the corner (ConfirmEmailCard) and in the dialog
// Profile opens (ConfirmEmailDialog).
const props = defineProps<{
  /** Full-size boxes, where there is room for them (the dialog); the card keeps them small. */
  roomy?: boolean
  /** On the corner card: one filled button closes the footer, as on the other corner cards. */
  card?: boolean
}>()
const { t } = useI18n()
const account = useAccountStore()
const notices = useNoticesStore()

const backend = useBackend()
/** The inbox the address lives in, opened by the card's button; none for other addresses. */
const inbox = computed(() => (props.card ? mailInbox(account.account?.email) : null))

function openInbox() {
  const url = inbox.value?.url
  if (!url) return
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

const code = ref('')
const checking = ref(false)
const field = ref<InstanceType<typeof CodeInput> | null>(null)
/** The code's boxes, folded until asked for. */
const codeOpen = ref(false)
async function openCode() {
  codeOpen.value = true
  await nextTick()
  field.value?.focus()
}

/** Seconds before a fresh email may be asked for again. */
const RESEND_AFTER = 30
const resendIn = ref(0)
const sending = ref(false)
const sent = ref(false)
let clock: ReturnType<typeof setInterval> | undefined
function startClock() {
  resendIn.value = RESEND_AFTER
  clearInterval(clock)
  clock = setInterval(() => {
    if (resendIn.value > 0) resendIn.value--
    else clearInterval(clock)
  }, 1000)
}
const resendLabel = computed(() =>
  resendIn.value > 0
    ? t('settings.account.confirmEmail.resendIn', {
        time: `0:${String(resendIn.value).padStart(2, '0')}`,
      })
    : t('settings.account.confirmEmail.resend'),
)

/** On the card: Later goes under the two buttons when the three do not fit on one line. */
const foot = ref<HTMLElement | null>(null)
const stacked = useFooterFit(foot, () => [props.card, inbox.value?.name, resendLabel.value])

/** What this says under the code: checking it, or that a fresh email went. */
const said = computed(() =>
  checking.value
    ? t('settings.account.checking')
    : sent.value
      ? t('settings.account.confirmEmail.sent')
      : '',
)

async function confirm() {
  if (checking.value || code.value.replace(/\D/g, '').length < 6) return
  checking.value = true
  sent.value = false
  try {
    if (await account.confirmEmail(code.value))
      notices.say({ key: 'confirm-email', text: t('settings.account.confirmEmail.done') })
  } finally {
    checking.value = false
  }
  // A wrong code, or one that is over, is typed over.
  if (account.confirmError) code.value = ''
}
/** Typing again takes what was said away, so the next thing is said afresh. */
function onCode() {
  if (account.confirmError === 'code' || account.confirmError === 'expired')
    account.confirmError = null
}
async function resend() {
  if (resendIn.value > 0 || sending.value) return
  sending.value = true
  sent.value = false
  try {
    if (!(await account.sendEmailCode())) return
    sent.value = true
    code.value = ''
    startClock()
  } finally {
    sending.value = false
  }
}

// The link clicked, or the code typed on another device: back in this window the account says
// so, and while this waits it asks now and then, for an email read on a phone beside it.
const LOOK_EVERY = 10_000
let look: ReturnType<typeof setInterval> | undefined
function back() {
  if (document.visibilityState === 'visible') void account.recheckConfirmation()
}
onMounted(() => {
  account.confirmError = null
  window.addEventListener('focus', back)
  document.addEventListener('visibilitychange', back)
  look = setInterval(back, LOOK_EVERY)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', back)
  document.removeEventListener('visibilitychange', back)
  clearInterval(look)
  clearInterval(clock)
  // What was said here is not said again on the card, or the next time the dialog opens.
  account.confirmError = null
})

/** Where the focus goes when a dialog opens on this: the boxes once open, else the way to them. */
const opener = ref<HTMLButtonElement | null>(null)
defineExpose({ focus: () => (codeOpen.value ? field.value?.focus() : opener.value?.focus()) })
</script>

<template>
  <form
    class="confirm-email"
    :class="{ roomy, card }"
    data-testid="confirm-email"
    @submit.prevent="confirm"
  >
    <!-- The link first, followed quietly (the click is noticed by itself): the code folded under one line. -->
    <template v-if="!codeOpen">
      <p class="fold">
        {{ t('settings.account.codeElsewhere') }}
        <button
          ref="opener"
          type="button"
          class="link"
          data-testid="confirm-email-code-open"
          @click="openCode"
        >
          {{ t('settings.account.typeCode') }}
        </button>
      </p>
    </template>
    <!-- The code from the email: it sends itself when full. -->
    <div v-else class="code">
      <CodeInput
        ref="field"
        v-model="code"
        :label="t('settings.account.confirmEmail.label')"
        :invalid="account.confirmError === 'code'"
        :busy="checking"
        @update:model-value="onCode"
        @complete="confirm"
      />
    </div>
    <!-- What went wrong is said right under where the code was typed. -->
    <p v-if="account.confirmError" class="said err" role="alert" data-testid="confirm-email-error">
      {{
        account.confirmError === 'code'
          ? t('settings.account.errors.code')
          : t(`settings.account.confirmEmail.${account.confirmError}`)
      }}
    </p>
    <!-- Always there for screen readers to hear what comes; it takes no room while it says nothing. -->
    <p v-else class="said" :class="{ quiet: !said }" role="status">{{ said }}</p>
    <div ref="foot" class="foot" :class="{ stacked: card && stacked }">
      <slot />
      <span v-if="card" class="gap" />
      <!-- On the card with no inbox to open, the fresh email is the filled button. -->
      <button
        type="button"
        :class="card ? (inbox ? 'ghost' : 'action primary') : 'link'"
        :disabled="resendIn > 0 || sending"
        data-testid="confirm-email-resend"
        @click="resend"
      >
        {{ resendLabel }}
      </button>
      <!-- On the card, the inbox the address lives in opens from the filled button, last on the right. -->
      <button
        v-if="inbox"
        type="button"
        class="action primary inbox"
        data-testid="confirm-email-open-inbox"
        @click="openInbox"
      >
        <!-- eslint-disable-next-line vue/no-v-html -- a bundled logo file -->
        <span class="logo" aria-hidden="true" v-html="inbox.logo" />
        {{ t('settings.account.openInbox', { name: inbox.name }) }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.confirm-email {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  position: relative;
  min-width: 0;
}
/* Six boxes that fit a corner card; a dialog has room for them at their own size. */
.confirm-email:not(.roomy) :deep(.code-input) {
  gap: 6px;
}
.confirm-email:not(.roomy) :deep(.box) {
  width: 36px;
  height: 44px;
  font-size: 19px;
}
.fold {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.code {
  animation: unfold var(--dur-drawer, 0.2s) var(--ease, ease-out);
}
@keyframes unfold {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .code {
    animation: none;
  }
}
.said {
  min-height: 16px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* Out of the flow while silent, so no blank line sits above the footer. */
.said.quiet {
  position: absolute;
  width: 1px;
  height: 1px;
  min-height: 0;
  overflow: hidden;
  clip-path: inset(50%);
}
.said.err {
  color: var(--danger);
}
/* The actions stand a little apart from the words above them. */
.foot {
  align-self: stretch;
  margin-top: var(--space-2);
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-4);
  font: var(--type-ui-meta);
}
.gap {
  flex: 1;
}
/* On the card, the footer closes on a filled button, as the update card does. */
.confirm-email.card .foot {
  flex-wrap: nowrap;
  align-items: center;
  gap: var(--space-2) var(--space-2);
}
.confirm-email.card .foot.stacked {
  flex-wrap: wrap;
  justify-content: flex-end;
}
.confirm-email.card .foot.stacked :slotted(.later) {
  order: 1;
  flex-basis: 100%;
  text-align: left;
}
.confirm-email.card .foot.stacked .gap {
  display: none;
}
.action.primary {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled {
  opacity: 0.55;
  cursor: default;
}
/* The open-inbox button carries the provider's own logo. */
.inbox {
  gap: var(--space-2);
}
/* Beside it on the card, Resend is the muted button. */
.ghost {
  height: 32px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-body-strong);
  white-space: nowrap;
  cursor: pointer;
}
.ghost:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
.ghost:disabled {
  opacity: 0.55;
  cursor: default;
}
.inbox .logo {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 1px;
  border-radius: 5px;
  background: var(--logo-chip);
}
.inbox .logo :deep(svg) {
  width: 100%;
  height: 100%;
}
.link {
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
.link:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.link:disabled {
  color: var(--ink-faint);
  text-decoration: none;
  cursor: default;
}
</style>
