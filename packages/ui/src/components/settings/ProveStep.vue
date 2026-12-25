<script setup lang="ts">
import { CloudError, type PasskeyProof } from '@shiro/core'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { passkeyFailure, proofTriesLeft, quietAfter } from '../../cloud/passkeys'
import { useAccountStore } from '../../stores/account'
import CodeInput from '../base/CodeInput.vue'
import { proofReason, proofText, type ProofAnswer, type ProofError, type ProofGiven } from './proof'

// The writer confirms it is them before something that adds a lasting way into the account:
// adding a passkey (PasskeySettings), or a first password (AccountProfile). It asks for the first
// proof the account accepts that this app can give (one of its passkeys, the authenticator's
// code, or a code emailed for it), with a link to the next. An emailed code goes out when it is
// shown, and a new one when it is over. What the proof is for is the screen's own (`give`), and
// so are the refusals only it knows (`refused`); the rest is said here in the same words.
const props = defineProps<{
  /** What the account accepts, strongest first. A passkey is offered only where it can run. */
  proofs: PasskeyProof[]
  /** The proof was taken: what follows it shows in its place (the default slot). */
  done?: boolean
  /** The `code` proof is a recovery code: the account has no authenticator app. */
  recovery?: boolean
  /** In a dialog, which has its own title and its own Cancel. */
  bare?: boolean
  /**
   * The session proved it is the writer a moment ago (Shiro Cloud's `provenUntil`): what the
   * proof is for goes at once with none, and the proof is asked only if Shiro Cloud asks after all.
   */
  proven?: boolean
  /** The prefix of each part's `data-testid`. */
  testId: string
  /** Does what the proof is for, with it; null once `done`. Throws what was refused. */
  give: (proof: ProofGiven | null) => Promise<unknown>
  /** Emails the code. */
  send: () => Promise<void>
  /** The proofs the account takes changed under the screen: they are asked again. */
  reload: () => Promise<void>
  /**
   * A refusal only the screen knows, of the email (`send`) or of the proof and what it is for
   * (`give`); undefined for the rest.
   */
  refused?: (
    e: unknown,
    given: ProofGiven | null,
    from: 'send' | 'give',
  ) => ProofAnswer | Promise<ProofAnswer>
}>()
const emit = defineEmits<{ cancel: [] }>()
const { t } = useI18n()
const account = useAccountStore()

/** The proofs the account accepts that this app can give, strongest first. */
const usable = computed(() => props.proofs.filter((p) => p !== 'passkey' || account.passkeysShow))
const at = ref(0)
const proof = computed(() => usable.value[at.value] ?? null)
const code = ref('')
const busy = ref(false)
const error = ref<ProofError | null>(null)
/** Words of the screen's own, for a refusal it answered. */
const said = ref<string | null>(null)
/** The emailed code was sent for this attempt. */
const emailed = ref(false)
const codeField = ref<{ focus: () => void } | null>(null)
const passkeyButton = ref<HTMLButtonElement | null>(null)
const resendButton = ref<HTMLButtonElement | null>(null)

/** What the proof is for is being given with none, the session being proven. */
const trying = ref(false)
onMounted(async () => {
  if (!props.proven) return void ask()
  trying.value = true
  await run({ proven: true })
  trying.value = false
})

function hush() {
  error.value = null
  said.value = null
}
/** The next proof the account accepts, for a writer without the first one at hand. */
async function other() {
  hush()
  at.value = (at.value + 1) % Math.max(1, usable.value.length)
  await ask()
}
async function ask() {
  code.value = ''
  if (proof.value === 'email' && !emailed.value) await sendCode()
  await nextTick()
  focusProof()
}
function focusProof() {
  if (proof.value === 'passkey') passkeyButton.value?.focus()
  else if (proof.value === 'email' && !emailed.value) resendButton.value?.focus()
  else codeField.value?.focus()
}
async function sendCode() {
  busy.value = true
  try {
    await props.send()
    emailed.value = true
  } catch (e) {
    if (e instanceof CloudError && e.status === 409 && e.code === 'two_step') {
      // Two-step sign-in was turned on meanwhile: its code is the proof now, not an email.
      await changed('email')
      return
    }
    const own = await props.refused?.(e, null, 'send')
    if (own !== undefined) said.value = own.say
    // Five emails a day.
    else
      error.value = e instanceof CloudError && e.status === 429 ? 'tooManyEmails' : proofReason(e)
  } finally {
    busy.value = false
  }
}
/** A fresh emailed code, for one that is over or was never sent. */
async function resend() {
  if (busy.value) return
  hush()
  code.value = ''
  await sendCode()
  if (!emailed.value) return
  await nextTick()
  codeField.value?.focus()
}
/**
 * The proofs the account takes changed under the screen (two-step sign-in turned on, or its last
 * passkey removed, on another device): asked again, and the first proof it takes now. Where they
 * still offer the proof that failed, it is only said, so nothing goes round.
 */
async function changed(gone: PasskeyProof) {
  await props.reload()
  if (usable.value.includes(gone)) {
    error.value = 'failed'
    return
  }
  at.value = 0
  emailed.value = false
  await ask()
}

/** Gives the proof (null once it was taken), then what it is for. */
async function run(given: ProofGiven | null) {
  if (busy.value) return
  hush()
  busy.value = true
  const started = Date.now()
  try {
    await props.give(given)
  } catch (e) {
    // Free before what follows: a disabled button takes no focus.
    busy.value = false
    await refusal(e, started, given)
  } finally {
    busy.value = false
  }
}
/** What giving the proof ran into: the screen's own refusal, the passkey's sheet, or the proof. */
async function refusal(e: unknown, started: number, given: ProofGiven | null) {
  // Proven no longer: Shiro Cloud asks for a proof after all, which is asked now.
  if (given && 'proven' in given) {
    if (e instanceof CloudError && e.status === 403 && e.code === 'proof') {
      account.provenOver()
      return ask()
    }
  }
  const own = await props.refused?.(e, given, 'give')
  if (own !== undefined) {
    said.value = own.say
    if (!own.again) return
    // The proof was spent with what was refused: it is asked again, and an emailed code with it.
    if (proof.value === 'email') emailed.value = false
    await nextTick()
    focusProof()
    return
  }
  const why = passkeyFailure(e)
  // A sheet closed says nothing; one that waited long and failed says so quietly.
  if (why === 'notAllowed') error.value = quietAfter(started) ? 'failed' : null
  else if (why === 'failed') error.value = 'failed'
  else if (why) return
  else if (e instanceof CloudError && e.status === 403 && e.code === 'proof') {
    // A passkey that did not prove it is the writer: the quiet line, and the button again.
    if (given?.passkey) {
      error.value = 'failed'
      return
    }
    // A wrong code is typed over. An emailed one with no tries left is over: a new one is sent.
    const over = !!given && 'emailCode' in given && proofTriesLeft(e) === 0
    error.value = over ? 'over' : 'wrong'
    if (over) emailed.value = false
    code.value = ''
    await nextTick()
    if (over) resendButton.value?.focus()
    else codeField.value?.focus()
  } else if (e instanceof CloudError && e.status === 409 && e.code === 'none') {
    // Its last passkey was removed meanwhile: it is no longer a proof.
    await changed('passkey')
  } else error.value = proofReason(e)
}
function onCode() {
  if (error.value === 'wrong' || error.value === 'over') error.value = null
}
function typed(value: string) {
  if (!value.trim()) return
  if (proof.value === 'code') void run({ code: value.trim() })
  else if (proof.value === 'email') void run({ emailCode: value })
}

/** The link to the next proof the account takes, named for it. */
const otherLabel = computed(() => {
  const next = usable.value[(at.value + 1) % Math.max(1, usable.value.length)]
  if (next === 'passkey') return t('settings.account.passkeys.otherPasskey')
  if (next === 'email') return t('settings.account.passkeys.otherEmail')
  if (next === 'code') return t('settings.account.passkeys.otherCode')
  return t('settings.account.passkeys.proveOther')
})

const errorText = computed(() => said.value ?? (error.value ? proofText(t, error.value) : ''))
</script>

<template>
  <div class="prove">
    <slot v-if="done" :again="() => run(null)" :busy="busy" />
    <template v-else-if="trying" />
    <template v-else-if="proof === 'passkey'">
      <small v-if="!bare">{{ t('settings.account.passkeys.provePasskey') }}</small>
      <div class="buttons">
        <button
          ref="passkeyButton"
          type="button"
          :class="bare ? 'shiro-button primary wide' : 'action primary'"
          :disabled="busy"
          :data-testid="`${testId}-prove-passkey`"
          @click="run({ passkey: true })"
        >
          {{ t('settings.account.secondPasskey') }}
        </button>
        <button v-if="!bare" type="button" class="action" @click="emit('cancel')">
          {{ t('settings.account.passkeys.cancel') }}
        </button>
      </div>
    </template>
    <template v-else-if="proof">
      <label class="code">
        <span>{{
          proof === 'email'
            ? t('settings.account.passkeys.proveEmail', { email: account.account?.email ?? '' })
            : recovery
              ? t('settings.account.passkeys.proveRecovery')
              : t('settings.account.passkeys.proveCode')
        }}</span>
        <!-- A recovery code: letters and a dash, typed out, then Continue. -->
        <input
          v-if="proof === 'code' && recovery"
          ref="codeField"
          v-model="code"
          class="shiro-input recovery"
          type="text"
          autocomplete="off"
          placeholder="xxxxx-xxxxx"
          autocapitalize="none"
          spellcheck="false"
          maxlength="16"
          :aria-invalid="error === 'wrong' || undefined"
          :data-testid="`${testId}-code`"
          @input="onCode"
          @keydown.enter.prevent="typed(code)"
        />
        <CodeInput
          v-else
          ref="codeField"
          v-model="code"
          :label="t('settings.account.secondLabel')"
          :invalid="error === 'wrong' || error === 'over'"
          :busy="busy"
          :test-id="`${testId}-code`"
          @update:model-value="onCode"
          @complete="typed"
        />
      </label>
      <div class="buttons">
        <button
          v-if="proof === 'code' && recovery"
          type="button"
          class="action primary"
          :disabled="busy"
          :data-testid="`${testId}-go`"
          @click="typed(code)"
        >
          {{ t('settings.account.secondGo') }}
        </button>
        <!-- The emailed code is over, or never went: a new one, when asked, as the confirmation email does. -->
        <button
          v-if="proof === 'email' && !emailed"
          ref="resendButton"
          type="button"
          class="action primary"
          :disabled="busy"
          :data-testid="`${testId}-resend`"
          @click="resend"
        >
          {{ t('settings.account.confirmEmail.resend') }}
        </button>
        <button v-if="!bare" type="button" class="action" @click="emit('cancel')">
          {{ t('settings.account.passkeys.cancel') }}
        </button>
      </div>
    </template>
    <div v-else-if="!bare" class="buttons">
      <button type="button" class="action" @click="emit('cancel')">
        {{ t('settings.account.passkeys.cancel') }}
      </button>
    </div>
    <button
      v-if="!done && !trying && usable.length > 1"
      type="button"
      class="link"
      :class="{ center: bare && proof === 'passkey' }"
      :data-testid="`${testId}-prove-other`"
      @click="other"
    >
      {{ otherLabel }}
    </button>
    <p v-if="errorText" class="err" role="alert" :data-testid="`${testId}-error`">
      {{ errorText }}
    </p>
  </div>
</template>

<style scoped>
/* Its parts sit in the step that holds it, spaced as the step spaces its own. */
.prove {
  display: contents;
}
small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.code {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.recovery {
  max-width: 18ch;
  font-variant-numeric: tabular-nums lining-nums;
  letter-spacing: 0.06em;
}
.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.link {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
  text-underline-offset: 3px;
  cursor: pointer;
}
.link.center {
  align-self: center;
}
.wide {
  width: 100%;
  justify-content: center;
}
.buttons:has(.wide) {
  display: block;
}
.action:disabled {
  opacity: 0.5;
  cursor: default;
}
.link:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>
