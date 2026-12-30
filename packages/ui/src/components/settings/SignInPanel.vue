<script setup lang="ts">
import { langOf } from '@shiro/core'
import { passwordStrength } from '@shiro/core'
import { useEventListener } from '@vueuse/core'
import { Eye, EyeOff, LockKeyhole, Mail } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { fieldOf } from '../../composables/useStrayTyping'
import { ghostOf, sideways, slideIn, useStepTurns } from '../../stepMotion'
import BrandArt from '../base/BrandArt.vue'
import CodeInput from '../base/CodeInput.vue'
import PasswordMeter from './PasswordMeter.vue'
import { mailInbox } from './mailInbox'
import appleLogo from '../../assets/sign-in/apple.svg?raw'
import googleLogo from '../../assets/sign-in/google.svg?raw'
import passkeyLogo from '../../assets/sign-in/passkey.svg?raw'

// The ways into an account, shared by Profile and Plan and usage when signed out: Google, Apple or
// an email, then the wait; or an email and a password. Its link sits by the Email label, and the
// password opens under the email already typed. Creating an account with a password does not
// wait for an email: the meter says how strong it is, Shiro Cloud holds it to the same rule, the
// writer is signed in at once, and the address is confirmed afterwards on a card in a corner
// (ConfirmEmailCard). Choosing a forgotten password again is the email sign-in with the new
// password: it is set once the email proves the address, and the wait says so.
// The email carries a link and a code, and either signs in: the link is the way the wait leads
// with, the code is typed in the wait, in any app; the link opened in this browser signs in at
// once (the web). So the web shows no code
// of its own: in another browser the link signs that browser in, and nobody approves this one
// from somewhere else. An app on a device (desktop, phone) cannot be opened by a link: its link
// opens a page that approves the device, and the wait shows the pairing code that page shows
// too, so nobody approves a sign-in someone else started. Google takes the tab itself on the
// web, and a browser page on a device, with the same pairing code.
// The sign-in page sets `bare`:
// it draws its own heading, the providers stack full width, and it offers no newsletter. The
// signed-out Profile sets `glass`: the same look over the snowy pond, its heading drawn by the host,
// and the newsletter kept.
// `mode` is the host's create account / sign in switch: under Create account the password is a
// new one, with its meter; under Sign in (or with no switch, as in Plan and usage) it signs in.
const props = defineProps<{
  title?: string
  bare?: boolean
  glass?: boolean
  mode?: 'join' | 'return'
}>()
const emit = defineEmits<{ password: [open: boolean] }>()

const { t, locale } = useI18n()
const account = useAccountStore()
const backend = useBackend()
/** The web: the email's link signs in at once in this browser, and a provider takes this tab. */
const here = !!backend.signInHere
/**
 * The web's human check (Turnstile): started unseen as soon as the form shows, so its answer is
 * ready when the writer sends it. When Cloudflare wants a click, a dialog shows its box, but only
 * once the writer has asked to sign in, and only until Shiro Cloud has the sign-in.
 */
const humanSlot = ref<HTMLElement | null>(null)
const humanAsking = ref(false)
const humanDialog = ref<HTMLElement | null>(null)
const humanTitleId = useId()
watch(humanSlot, (el, _old, onCleanup) => {
  if (!el || !backend.humanCheck) return
  onCleanup(
    backend.humanCheck(el, {
      lang: langOf(locale.value),
      asking: (on) => (humanAsking.value = on),
    }),
  )
})
const checking = computed(
  () =>
    humanAsking.value && (account.passwordSent || (!!account.pending && !account.pending.started)),
)
watch(checking, (on) => {
  if (on) void nextTick(() => humanDialog.value?.focus())
})
/** The code from the email, as typed in the wait. */
const code = ref('')
const codeId = useId()
const codeField = ref<InstanceType<typeof CodeInput> | null>(null)
const entering = ref(false)
// The wait leads with the link: clicking it in the email signs in, and this page follows by
// itself. The code is the second way in, for an email read on another device: folded under one
// line until asked for, or until the writer comes back to this window still signed out, which
// almost always means the email was opened somewhere else.
const codeOpen = ref(false)
/** The inbox the address lives in, for a button that opens it; none for other addresses. */
const inbox = computed(() =>
  account.waiting?.method === 'email' ? mailInbox(account.waiting.email) : null,
)
/** Seconds before a fresh email may be asked for. */
const RESEND_AFTER = 30
const resendIn = ref(0)
const sentAgain = ref(false)
let clock: ReturnType<typeof setInterval> | undefined
function startResendClock() {
  resendIn.value = RESEND_AFTER
  clearInterval(clock)
  clock = setInterval(() => {
    if (resendIn.value > 0) resendIn.value--
    else clearInterval(clock)
  }, 1000)
}
const resendLabel = computed(() =>
  resendIn.value > 0
    ? t('settings.account.resendIn', { time: `0:${String(resendIn.value).padStart(2, '0')}` })
    : t('settings.account.resend'),
)
watch(
  () => account.waiting?.method,
  (method) => {
    code.value = ''
    codeOpen.value = false
    sentAgain.value = false
    if (method === 'email') startResendClock()
    else clearInterval(clock)
  },
  { immediate: true },
)
async function openCode() {
  codeOpen.value = true
  await nextTick()
  codeField.value?.focus()
}
function openInbox() {
  const url = inbox.value?.url
  if (!url) return
  if (backend.openExternal) backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}
function resend() {
  if (resendIn.value > 0) return
  sentAgain.value = true
  startResendClock()
  setTimeout(() => (sentAgain.value = false), 3000)
  void account.resend(lang.value)
}
async function enterCode() {
  if (entering.value || code.value.replace(/\D/g, '').length < 6) return
  entering.value = true
  try {
    await account.enterCode(code.value)
  } finally {
    entering.value = false
  }
  // A wrong code is typed over.
  if (account.error === 'code') {
    code.value = ''
    await nextTick()
    codeField.value?.focus()
  }
}
/** Typing again takes the "wrong code" away, so the next wrong one is said afresh. */
function onCode() {
  if (account.error === 'code') account.error = null
}
// Back in this window, still waiting: the email was most likely read somewhere else.
let away = false
let backTimer: ReturnType<typeof setTimeout> | undefined
function leave() {
  if (account.waiting?.method === 'email') away = true
}
function back() {
  if (!away) return
  away = false
  // A link clicked in this browser signs this page in a moment later: give it that moment.
  clearTimeout(backTimer)
  backTimer = setTimeout(() => {
    if (account.waiting?.method === 'email' && !codeOpen.value) void openCode()
  }, 1200)
}
function onVisibility() {
  if (document.visibilityState === 'hidden') leave()
  else back()
}
onMounted(() => {
  window.addEventListener('blur', leave)
  window.addEventListener('focus', back)
  document.addEventListener('visibilitychange', onVisibility)
})
onBeforeUnmount(() => {
  window.removeEventListener('blur', leave)
  window.removeEventListener('focus', back)
  document.removeEventListener('visibilitychange', onVisibility)
  clearInterval(clock)
  clearTimeout(backTimer)
})
/**
 * The second step of an account with two-step sign-in: the authenticator's code, asked first.
 * A recovery code works only once, so it waits behind a link of its own rather than sharing the
 * field: the server takes either, but the field is set up for one (digits, autofill) or the other.
 */
const step = ref('')
const stepId = useId()

/**
 * Signing in, then waiting for the link or asked for the second step: each comes in from the
 * right as the one before goes off to the left, and Back or Cancel plays it the other way
 * (stepMotion.ts). The caret is in the code's boxes at once.
 */
const panelEl = ref<HTMLElement>()
const STAGES = { form: 0, waiting: 1, second: 2 } as const
useStepTurns<keyof typeof STAGES>(
  () => (!account.waiting ? 'form' : account.secondStep ? 'second' : 'waiting'),
  (from, to) => {
    const host = panelEl.value
    if (!host) return null
    const by: 1 | -1 = STAGES[to] < STAGES[from] ? -1 : 1
    const leave = ghostOf(host, [...host.children], '', { frames: sideways(by), duration: 200 })
    return () => {
      leave()
      slideIn([...host.children], by, { distance: 32 })
    }
  },
)
/** The six boxes for the app's code, or the field for a recovery code: whichever is shown. */
const stepField = ref<{ focus: () => void } | null>(null)
const recovery = ref(false)
/**
 * The account has two-step sign-in with passkeys alone: there is no authenticator's code to ask
 * for, so the field takes a recovery code, under the passkey where this app runs one, and on its
 * own, saying why, where it runs none.
 */
const noApp = computed(() => !account.secondAuthenticator)
const byRecovery = computed(() => recovery.value || noApp.value)
/**
 * The second step may be a passkey: this app runs one, or hands it to the system browser (the
 * desktop app).
 */
const stepPasskey = computed(() => account.secondPasskey || account.secondHandoff)
/**
 * With an authenticator app, its code comes first (the caret is already in the boxes) and the
 * passkey is a quiet link under them. With passkeys alone there is no code to type: the passkey
 * is the one button, and a recovery code waits behind a link, so the screen never shows two
 * buttons at once.
 */
const passkeyLeads = computed(() => stepPasskey.value && noApp.value && !recovery.value)
/**
 * The passkey's button or link. It is never started without a press (Safari wants a gesture),
 * so where it leads the button takes the focus, not the sheet.
 */
const secondPasskeyButton = ref<HTMLButtonElement | null>(null)
watch(
  () => account.secondStep,
  async (asked) => {
    step.value = ''
    recovery.value = false
    if (!asked) return
    await nextTick()
    if (passkeyLeads.value) secondPasskeyButton.value?.focus()
    else stepField.value?.focus()
  },
  { immediate: true },
)
/** The passkey's sheet is open for the second step. Its own flag: the email's code may be checking. */
const stepping = ref(false)
async function secondWithPasskey() {
  // Handed to the browser: the panel waits for it there, and a second press starts it afresh.
  if (account.secondHandoff) return void account.enterSecondStepByHandoff(handoffOwner)
  if (stepping.value || entering.value) return
  stepping.value = true
  try {
    await account.enterSecondStepWithPasskey()
  } finally {
    stepping.value = false
  }
  // The account no longer holds a passkey: its button went with the focus, which goes to the code.
  if (account.secondStep && !account.secondPasskey) {
    await nextTick()
    stepField.value?.focus()
  }
}
async function useRecovery(on: boolean) {
  recovery.value = on
  step.value = ''
  if (account.error === 'second' || account.error === 'secondPasskey') account.error = null
  await nextTick()
  if (passkeyLeads.value) secondPasskeyButton.value?.focus()
  else stepField.value?.focus()
}
/** Typing over a wrong code clears what was said about it. */
function onStep() {
  if (account.error === 'second' || account.error === 'secondPasskey') account.error = null
}
async function enterSecondStep() {
  if (entering.value || !step.value.trim()) return
  entering.value = true
  try {
    await account.enterSecondStep(step.value)
  } finally {
    entering.value = false
  }
  if (account.error === 'second') {
    step.value = ''
    await nextTick()
    stepField.value?.focus()
  }
}
// A sign-in asked before this window was loaded again is still awaited.
onMounted(async () => {
  await account.restore()
  await account.resume()
})

const email = ref('')
const password = ref('')
const newsletter = ref(false)
const passwordOpen = ref(false)
/** Signing in with a password forgotten: a new one, set once the email proves the address. */
const forgot = ref(false)
/** The password typed is a new one: creating the account, or choosing it again. */
const choosing = computed(() => passwordOpen.value && (props.mode === 'join' || forgot.value))
const strong = computed(() => passwordStrength(password.value, email.value.trim()).ok)
/** Pressed with a password the meter refuses: the meter says why, the field takes the focus. */
const tried = ref(false)
/** The password in plain text, while the writer checks what they typed. */
const shown = ref(false)
/** The account is being created: the button waits, so it is not asked for twice. */
const creating = ref(false)
const emailField = ref<HTMLInputElement | null>(null)
const passwordField = ref<HTMLInputElement | null>(null)
const emailId = useId()
const passwordId = useId()
/** The look over the pond's glass, for the sign-in page and the signed-out Profile. */
const stacked = computed(() => props.bare || props.glass)
const lang = computed<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(() => langOf(locale.value))

/**
 * Another way in was pressed: the autofill's passkey request stops until it is over, so it never
 * takes the browser from the sheet or the wait the writer chose.
 */
const pressed = ref(false)
function another<T>(going: Promise<T>): Promise<T> {
  pressed.value = true
  account.stopAutofill(autofillOwner)
  return going.finally(() => (pressed.value = false))
}
async function submit() {
  if (choosing.value) {
    if (!email.value.includes('@') || creating.value) return
    if (!strong.value) {
      tried.value = true
      passwordField.value?.focus()
      return
    }
    const opts = { newsletter: !props.bare && newsletter.value, locale: lang.value }
    // A forgotten password is set once the email proves the address: the wait.
    if (forgot.value)
      return void another(
        account.signIn('email', {
          email: email.value.trim(),
          password: password.value,
          ...opts,
        }),
      )
    // A new account is there at once; its address is confirmed afterwards, from inside.
    creating.value = true
    try {
      await another(account.signUp(email.value.trim(), password.value, opts))
      // Signed in: what was typed is not kept in the page.
      if (account.account) password.value = ''
    } finally {
      creating.value = false
    }
    return
  }
  if (passwordOpen.value) {
    void another(account.signInWithPassword(email.value.trim(), password.value))
    return
  }
  if (!email.value.includes('@')) return
  void another(
    account.signIn('email', {
      email: email.value.trim(),
      newsletter: !props.bare && newsletter.value,
      locale: lang.value,
    }),
  )
}
/**
 * Sign in with Apple shows once Shiro Cloud can finish it: without its APPLE_* keys it would
 * answer 503, so the button waits for the server to say so (`GET /v1/auth/providers`). Only the
 * web and phone apps ask, which are made of the cloud: the desktop app calls no Shiro host before
 * the writer signs in, so it keeps the button hidden.
 */
const appleSignIn = ref(false)
/**
 * Passkeys show once the host runs them, Shiro Cloud names an RP ID and this page may use it.
 * A host that runs none (the desktop app) asks nothing more than before; the web asks the
 * providers once, for Apple and passkeys both. `autofillReady`: the browser can also offer them
 * in the email field's autofill.
 */
const autofillReady = ref(false)
const mounted = ref(false)
onMounted(async () => {
  mounted.value = true
  const cloud = backend.cloud
  if (!cloud) return
  const [p] = await Promise.all([
    backend.cloudOnly ? cloud.providers() : null,
    account.checkPasskeys(),
  ])
  appleSignIn.value = p?.apple ?? false
  if (account.passkeysShow) autofillReady.value = await account.passkeyAutofill()
})
/**
 * The email field offers saved passkeys while the form is shown and nothing else is under way.
 * Every panel mounted asks; the store keeps one request, for the panel that asked last.
 */
const autofillOwner = {}
/** This panel, as the one that started a passkey handoff: when it goes, that wait stops. */
const handoffOwner = {}
const autofillWanted = computed(
  () =>
    mounted.value &&
    autofillReady.value &&
    account.passkeysShow &&
    !account.account &&
    !account.pending &&
    !pressed.value,
)
watch(autofillWanted, (on) => {
  if (on) account.startAutofill(autofillOwner, lang.value)
  else account.stopAutofill(autofillOwner)
})
onBeforeUnmount(() => {
  mounted.value = false
  account.stopAutofill(autofillOwner)
  account.stopHandoff(handoffOwner)
})
/** The email field's autofill words: passkeys join what the password form makes it, last. */
const emailAutocomplete = computed(
  () => `${passwordOpen.value ? 'username' : 'email'}${account.passkeysShow ? ' webauthn' : ''}`,
)
const passkeyBusy = ref(false)
/**
 * The passkey's button: this app's own sheet where it runs passkeys, else the system browser (the
 * desktop app), which the button shows for without asking Shiro Cloud: its first request is made
 * on the press. The wait then takes the panel, in the provider's words. Not under Create account:
 * someone new has no passkey yet. The email field's autofill still offers one there.
 */
const passkeyButton = computed(
  () => props.mode !== 'join' && (account.passkeysShow || account.handoffShow),
)
async function withPasskey() {
  if (!account.passkeysShow) return void another(account.signInByHandoff(handoffOwner))
  if (passkeyBusy.value) return
  passkeyBusy.value = true
  try {
    await another(account.signInWithPasskey(lang.value))
  } finally {
    passkeyBusy.value = false
  }
}
function withProvider(method: 'google' | 'apple') {
  void another(
    account.signIn(method, {
      newsletter: !props.bare && newsletter.value,
      locale: lang.value,
    }),
  )
}
/** What went wrong, said under the form; the codes' own errors are said where they were typed. */
const errorText = computed(() => {
  const e = account.error
  if (!e || e === 'code' || e === 'second' || e === 'secondPasskey') return null
  if (e === 'passkeyUnknown' || e === 'passkeyFailed' || e === 'passkeyOff')
    return t(`settings.account.${e}`)
  return t(`settings.account.errors.${e}`)
})
/**
 * The provider's page is taking this tab (the web): the form stays, and takes nothing more. Not
 * before Shiro Cloud has the sign-in: until then the web's human check may want a click here.
 */
const leaving = computed(() => !!account.pending?.here && !!account.pending.started)
// Turning between Create account and Sign in: what was typed in the password no longer fits, and
// the email takes the focus again, so the writer types on at once.
watch(
  () => props.mode,
  async () => {
    forgot.value = false
    tried.value = false
    password.value = ''
    account.error = null
    await nextTick()
    focusEmail()
  },
)
watch(password, () => (tried.value = false))
async function forgotPassword() {
  forgot.value = true
  password.value = ''
  account.error = null
  await nextTick()
  passwordField.value?.focus()
}
async function togglePassword() {
  passwordOpen.value = !passwordOpen.value
  emit('password', passwordOpen.value)
  forgot.value = false
  tried.value = false
  password.value = ''
  shown.value = false
  account.error = null
  if (!passwordOpen.value) return
  await nextTick()
  // The password once there is an email to go with it; until then, the email.
  if (email.value.trim()) passwordField.value?.focus()
  else emailField.value?.focus()
}

// On the sign-in page and the signed-out Profile, the email is all there is to type: it has the
// focus as soon as the form shows (not on a touch screen, where it would throw up the keyboard),
// and letters typed while no field has the focus land in it.
const touch = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
function focusEmail() {
  if (!stacked.value || touch) return
  const active = document.activeElement
  if (active instanceof HTMLElement && active !== document.body && fieldOf(active)) return
  emailField.value?.focus({ preventScroll: true })
}
onMounted(() => void nextTick(focusEmail))
// Back from the wait (Cancel), the form opens on the email again.
watch(
  () => !!account.waiting,
  async (waiting) => {
    if (waiting) return
    await nextTick()
    focusEmail()
  },
)
/** Menus, lists and canvases keep the letters typed in them. */
const OWNS_KEYS =
  '[role=menu], [role=menubar], [role=listbox], [role=combobox], [role=application], [role=slider], [role=tree], [data-own-keys]'
// Captured before the project's own stray typing, which would send the letter to the manuscript.
useEventListener(
  window,
  'keydown',
  (e: KeyboardEvent) => {
    if (!stacked.value || e.defaultPrevented || e.isComposing) return
    if (e.metaKey || e.ctrlKey || e.altKey) return
    // Printable keys only; an address has no spaces, and Space keeps pressing buttons.
    if (e.key.length !== 1 || e.key === ' ') return
    const field = emailField.value
    if (!field?.isConnected || !field.getClientRects().length || field.closest('[inert]')) return
    const at = e.target instanceof Element ? e.target : null
    if (fieldOf(at)) return
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && fieldOf(active)) return
    if (at?.closest(OWNS_KEYS)) return
    // Something open over the form (a dialog, a menu) keeps the keys.
    const over = document.querySelector<HTMLElement>(
      ':is([role=dialog], [role=alertdialog], [role=menu], [role=listbox]):not([data-state="closed"])',
    )
    if (over && !over.contains(field)) return
    e.preventDefault()
    email.value += e.key
    field.focus({ preventScroll: true })
  },
  { capture: true },
)
</script>

<template>
  <div ref="panelEl" class="panel" :class="{ bare, scenic: stacked }">
    <section
      v-if="account.waiting"
      class="waiting"
      :class="{ 'shiro-island': !stacked }"
      data-testid="sign-in-waiting"
    >
      <div class="waiting-head">
        <BrandArt name="heron-waiting" class="heron" />
        <div
          v-if="!stacked || account.secondStep || account.waiting.method !== 'email'"
          role="status"
        >
          <!-- Over the pond the host says this in its heading. -->
          <b v-if="!stacked">{{
            account.secondStep
              ? recovery && !noApp
                ? t('settings.account.secondRecoveryTitle')
                : t('settings.account.secondTitle')
              : account.waiting.method === 'email'
                ? t('settings.account.checkEmail', { email: account.waiting.email })
                : t('settings.account.finishInBrowser')
          }}</b>
          <small v-if="!account.secondStep || !passkeyLeads">{{
            account.secondStep
              ? noApp && !stepPasskey
                ? t('settings.account.secondNoPasskey')
                : recovery
                  ? t('settings.account.secondRecoveryHint')
                  : t('settings.account.secondHint')
              : account.waiting.method !== 'email'
                ? t('settings.account.waitingHintBrowser')
                : account.waiting.password
                  ? t('settings.account.waitingHintPassword')
                  : t('settings.account.waitingHint')
          }}</small>
        </div>
      </div>
      <!-- The address is proven, and the account has two-step sign-in: its second step. -->
      <template v-if="account.secondStep">
        <!-- Passkeys alone: the passkey leads, and a recovery code stays under it. -->
        <template v-if="passkeyLeads">
          <button
            ref="secondPasskeyButton"
            type="button"
            class="shiro-button primary passkey-step"
            :disabled="stepping"
            data-testid="sign-in-second-passkey"
            @click="secondWithPasskey"
          >
            <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
            <span class="logo" aria-hidden="true" v-html="passkeyLogo" />
            {{ t('settings.account.secondPasskey') }}
          </button>
          <!-- Handed to the browser: this window waits for it there, as for Google. -->
          <template v-if="account.handoff === 'second'">
            <p class="live" role="status" data-testid="sign-in-second-browser">
              <i aria-hidden="true" />{{ t('settings.account.finishInBrowser') }}
            </p>
            <button
              type="button"
              class="link"
              data-testid="sign-in-second-browser-cancel"
              @click="account.stopHandoff()"
            >
              {{ t('settings.account.cancel') }}
            </button>
          </template>
          <p v-if="account.error === 'secondPasskey'" class="err" role="alert">
            {{ t('settings.account.errors.secondPasskeyRecovery') }}
          </p>
        </template>
        <form
          v-if="!passkeyLeads"
          class="code-form"
          data-testid="sign-in-second-form"
          @submit.prevent="enterSecondStep"
        >
          <!-- Over the pond the hint above already says what goes in the boxes. -->
          <label :for="stepId" :class="{ 'sr-only': stacked && !noApp && !recovery }">{{
            byRecovery
              ? t('settings.account.secondRecoveryLabel')
              : t('settings.account.secondLabel')
          }}</label>
          <!-- The app's code: six boxes, like the email's, and it sends itself when full. -->
          <template v-if="!byRecovery">
            <CodeInput
              :id="stepId"
              ref="stepField"
              v-model="step"
              :invalid="account.error === 'second'"
              :busy="entering"
              test-id="sign-in-second-input"
              @update:model-value="onStep"
              @complete="enterSecondStep"
            />
            <p v-if="account.error === 'second'" class="err" role="alert">
              {{ t('settings.account.errors.second') }}
            </p>
            <p v-else class="code-note" aria-live="polite">
              {{ entering ? t('settings.account.checking') : '' }}
            </p>
          </template>
          <!-- A recovery code: letters and a dash, typed out, then Continue. -->
          <template v-else>
            <input
              :id="stepId"
              ref="stepField"
              v-model="step"
              class="shiro-input step-input"
              type="text"
              autocomplete="off"
              placeholder="xxxxx-xxxxx"
              autocapitalize="none"
              spellcheck="false"
              maxlength="16"
              required
              data-testid="sign-in-second-input"
            />
            <p v-if="account.error === 'second'" class="err" role="alert">
              {{ t('settings.account.errors.secondRecovery') }}
            </p>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="entering"
              data-testid="sign-in-second-go"
            >
              {{ t('settings.account.secondGo') }}
            </button>
          </template>
        </form>
        <!-- The other ways, as small links: a passkey, then a recovery code (or back to the
             app's). With passkeys alone, the recovery code is the only other way. -->
        <p v-if="!noApp || stepPasskey" class="ways">
          <button
            v-if="stepPasskey && !passkeyLeads"
            ref="secondPasskeyButton"
            type="button"
            class="link"
            :disabled="stepping"
            data-testid="sign-in-second-passkey"
            @click="secondWithPasskey"
          >
            {{ t('settings.account.secondPasskeyInstead') }}
          </button>
          <button
            v-if="!recovery"
            type="button"
            class="link"
            data-testid="sign-in-second-recovery"
            @click="useRecovery(true)"
          >
            {{ t('settings.account.secondUseRecovery') }}
          </button>
          <button
            v-else-if="!noApp"
            type="button"
            class="link"
            data-testid="sign-in-second-app"
            @click="useRecovery(false)"
          >
            {{ t('settings.account.secondUseApp') }}
          </button>
        </p>
        <template v-if="stepPasskey && !passkeyLeads">
          <template v-if="account.handoff === 'second'">
            <p class="live" role="status" data-testid="sign-in-second-browser">
              <i aria-hidden="true" />{{ t('settings.account.finishInBrowser') }}
            </p>
            <button
              type="button"
              class="link"
              data-testid="sign-in-second-browser-cancel"
              @click="account.stopHandoff()"
            >
              {{ t('settings.account.cancel') }}
            </button>
          </template>
          <p v-if="account.error === 'secondPasskey'" class="err" role="alert">
            {{
              noApp
                ? t('settings.account.errors.secondPasskeyRecovery')
                : t('settings.account.errors.secondPasskey')
            }}
          </p>
        </template>
        <div class="waiting-foot">
          <button type="button" class="link" @click="account.cancel()">
            {{ t('settings.account.otherAddress') }}
          </button>
        </div>
      </template>
      <template v-else-if="account.waiting.method === 'email'">
        <!-- The link first: open the inbox, and this window says it is waiting for the click. -->
        <template v-if="!codeOpen">
          <button
            v-if="inbox"
            type="button"
            class="shiro-button primary inbox"
            data-testid="sign-in-open-inbox"
            @click="openInbox"
          >
            <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
            <span class="logo" aria-hidden="true" v-html="inbox.logo" />
            {{ t('settings.account.openInbox', { name: inbox.name }) }}
          </button>
          <p class="live" role="status" data-testid="sign-in-live">
            <i aria-hidden="true" />{{ t('settings.account.waitingForLink') }}
          </p>
          <!-- An app on a device: the link opens a page that approves it, showing this code too. -->
          <i18n-t
            v-if="!here && account.waiting.code"
            keypath="settings.account.pairingLine"
            tag="p"
            class="pairing-line"
            scope="global"
          >
            <template #code>
              <b data-testid="sign-in-code">{{ account.waiting.code }}</b>
            </template>
          </i18n-t>
          <p class="fold">
            {{ t('settings.account.codeElsewhere') }}
            <button type="button" class="link" data-testid="sign-in-code-open" @click="openCode">
              {{ t('settings.account.typeCode') }}
            </button>
          </p>
        </template>
        <!-- The code from the email, the way in from another device: it sends itself when full. -->
        <form v-else class="code-form" data-testid="sign-in-code-form" @submit.prevent="enterCode">
          <label :for="codeId">{{ t('settings.account.codeLabel') }}</label>
          <CodeInput
            :id="codeId"
            ref="codeField"
            v-model="code"
            :invalid="account.error === 'code'"
            :busy="entering"
            @update:model-value="onCode"
            @complete="enterCode"
          />
          <!-- A wrong code is said right under where it was typed. -->
          <p v-if="account.error === 'code'" class="err" role="alert">
            {{ t('settings.account.errors.code') }}
          </p>
          <p v-else class="code-note" aria-live="polite">
            {{ entering ? t('settings.account.checking') : '' }}
          </p>
        </form>
        <div class="waiting-foot">
          <button type="button" class="link" @click="account.cancel()">
            {{ t('settings.account.otherAddress') }}
          </button>
          <span v-if="sentAgain" role="status">{{ t('settings.account.sentAgain') }}</span>
          <button
            v-else
            type="button"
            class="link"
            :disabled="resendIn > 0"
            data-testid="sign-in-resend"
            @click="resend"
          >
            {{ resendLabel }}
          </button>
        </div>
      </template>
      <template v-else>
        <!-- An app on a device: the page that approves it shows the same pairing code. -->
        <div v-if="!here && account.waiting.code" class="pairing">
          <small>{{ t('settings.account.codeHint') }}</small>
          <span
            class="code"
            role="img"
            :aria-label="account.waiting.code"
            data-testid="sign-in-code"
          >
            <span
              v-for="(c, i) in account.waiting.code"
              :key="i"
              :class="{ gap: c === ' ' }"
              aria-hidden="true"
              >{{ c }}</span
            >
          </span>
        </div>
        <button
          type="button"
          class="shiro-button"
          data-testid="sign-in-cancel"
          @click="account.cancel()"
        >
          {{ t('settings.account.cancel') }}
        </button>
      </template>
    </section>

    <form
      v-else
      class="signin"
      :class="{ 'shiro-island': !stacked }"
      :aria-busy="leaving"
      :inert="leaving"
      @submit.prevent="submit"
    >
      <h4 v-if="!stacked" class="title">{{ title ?? t('settings.account.join') }}</h4>
      <div class="field">
        <div class="field-head">
          <label :for="emailId">{{ t('settings.account.email') }}</label>
          <button
            type="button"
            class="link"
            data-testid="use-password"
            :aria-expanded="passwordOpen"
            @click="togglePassword"
          >
            {{
              passwordOpen ? t('settings.account.linkInstead') : t('settings.account.usePassword')
            }}
          </button>
        </div>
        <input
          :id="emailId"
          ref="emailField"
          v-model="email"
          class="shiro-input"
          type="email"
          :autocomplete="emailAutocomplete"
          :placeholder="t('settings.account.emailPlaceholder')"
          required
          data-testid="sign-in-email"
        />
      </div>
      <Transition name="soak">
        <div v-if="passwordOpen" class="field">
          <div class="field-head">
            <label :for="passwordId">{{
              forgot ? t('settings.account.newPassword') : t('settings.account.password')
            }}</label>
            <button
              v-if="!choosing && stacked"
              type="button"
              class="link"
              data-testid="forgot-password"
              @click="forgotPassword"
            >
              {{ t('settings.account.forgotPassword') }}
            </button>
          </div>
          <span class="secret">
            <input
              :id="passwordId"
              ref="passwordField"
              v-model="password"
              class="shiro-input"
              :type="shown ? 'text' : 'password'"
              :autocomplete="choosing ? 'new-password' : 'current-password'"
              :placeholder="
                forgot
                  ? t('settings.account.resetPasswordPlaceholder')
                  : choosing
                    ? t('settings.account.newPasswordPlaceholder')
                    : t('settings.account.passwordPlaceholder')
              "
              :aria-invalid="tried && !strong"
              required
              data-testid="sign-in-password"
            />
            <button
              type="button"
              class="eye"
              :aria-label="
                shown ? t('settings.account.hidePassword') : t('settings.account.showPassword')
              "
              :aria-pressed="shown"
              data-testid="show-password"
              @click="shown = !shown"
            >
              <EyeOff v-if="shown" :size="18" :stroke-width="1.8" aria-hidden="true" />
              <Eye v-else :size="18" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </span>
          <PasswordMeter v-if="choosing" :password="password" :email="email" />
          <small v-if="choosing && !password" class="fine left">{{
            forgot ? t('settings.account.forgotHint') : t('settings.account.passwordRule')
          }}</small>
        </div>
      </Transition>
      <button
        type="submit"
        class="shiro-button primary go"
        :disabled="creating"
        data-testid="sign-in-link"
      >
        <!-- What the button does, as the passkey's button shows its own: an email, or the password. -->
        <Mail
          v-if="!passwordOpen || forgot"
          class="lead"
          :size="16"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <LockKeyhole v-else class="lead" :size="16" :stroke-width="1.8" aria-hidden="true" />
        {{
          !passwordOpen
            ? t('settings.account.sendLink')
            : forgot
              ? t('settings.account.resetPassword')
              : choosing
                ? t('settings.account.createAccount')
                : t('settings.account.passwordSignIn')
        }}
      </button>
      <Transition name="soak">
        <small v-if="!passwordOpen" class="fine">{{
          stacked ? t('settings.account.noPassword') : t('settings.account.fine')
        }}</small>
      </Transition>
      <!-- Email first, then the other ways in under the divider: Google, Apple, a passkey. -->
      <Transition name="soak">
        <div v-if="!passwordOpen" class="or">{{ t('settings.account.or') }}</div>
      </Transition>
      <Transition name="soak">
        <div v-if="!passwordOpen" class="providers">
          <button type="button" class="shiro-button" @click="withProvider('google')">
            <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
            <span class="logo" aria-hidden="true" v-html="googleLogo" />
            {{ stacked ? t('settings.account.continueGoogle') : t('settings.account.google') }}
          </button>
          <button
            v-if="appleSignIn"
            type="button"
            class="shiro-button"
            @click="withProvider('apple')"
          >
            <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
            <span class="logo" aria-hidden="true" v-html="appleLogo" />
            {{ stacked ? t('settings.account.continueApple') : t('settings.account.apple') }}
          </button>
          <button
            v-if="passkeyButton"
            type="button"
            class="shiro-button passkey"
            :disabled="passkeyBusy"
            data-testid="sign-in-passkey"
            @click="withPasskey"
          >
            <!-- eslint-disable-next-line vue/no-v-html -- bundled logo file, no outside input -->
            <span class="logo" aria-hidden="true" v-html="passkeyLogo" />
            {{ t('settings.account.passkeySignIn') }}
          </button>
        </div>
      </Transition>
      <Transition name="soak">
        <label v-if="!bare && !passwordOpen" class="check">
          <input v-model="newsletter" type="checkbox" data-testid="newsletter" />
          <span>{{ t('settings.account.newsletterOptIn') }}</span>
        </label>
      </Transition>
      <!-- What the host page adds at the foot of the form, such as the sign-in page's terms. -->
      <slot name="fine" />
    </form>
    <!--
      The web's human check: unseen until Cloudflare wants a click on a sign-in asked here. Kept
      out of the form: an email sign-in swaps the form for the wait before Cloudflare answers,
      and the box must outlive that swap or the sign-in goes without its check.
    -->
    <Teleport v-if="backend.humanCheck" to="body">
      <div v-show="checking" class="shiro-overlay" @click="account.cancel()" />
      <div
        ref="humanDialog"
        class="human"
        :class="checking ? 'shiro-dialog' : 'human-idle'"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="humanTitleId"
        :aria-hidden="!checking"
        :inert="!checking"
        tabindex="-1"
        data-testid="human-check"
        :data-open="checking || undefined"
        @keydown.esc="account.cancel()"
      >
        <h2 :id="humanTitleId" class="shiro-dialog-title">
          {{ t('settings.account.humanTitle') }}
        </h2>
        <p class="shiro-dialog-text">{{ t('settings.account.humanText') }}</p>
        <div ref="humanSlot" class="human-box" />
        <div class="shiro-dialog-actions">
          <button type="button" class="shiro-button" @click="account.cancel()">
            {{ t('settings.account.cancel') }}
          </button>
        </div>
      </div>
    </Teleport>
    <p v-if="errorText" class="err" role="alert" data-testid="sign-in-error">
      {{ errorText }}
    </p>
  </div>
</template>

<style scoped>
/* The code as tiles, one per digit, as on the page that finishes the sign-in. */
.code {
  display: flex;
  gap: 4px;
  margin-top: 8px;
  font: var(--type-ui-heading);
  font-variant-numeric: tabular-nums lining-nums;
  color: var(--ink);
}
.code span {
  min-width: 1.15em;
  padding: 8px 6px;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  text-align: center;
}
.code span.gap {
  min-width: 0.5em;
  padding: 0;
  border: 0;
  background: none;
}
.signin[aria-busy='true'] {
  opacity: 0.6;
}
.panel {
  /* Where a stage left behind is laid while it goes. */
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  align-items: flex-start;
  min-width: 0;
}
.signin {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 18px;
}
.signin .title {
  margin: 0 0 2px;
  font: var(--type-ui-heading);
  color: var(--ink);
}
.signin .shiro-button {
  justify-content: center;
}
/* The email's button leads with its icon, spaced as the passkey's. */
.go {
  gap: var(--space-2);
}
.go .lead {
  flex: none;
}
.providers {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}
.providers .shiro-button {
  padding-inline: 10px;
  gap: var(--space-2);
}
/* The passkey's button takes a row of its own beside the two providers. */
.providers .passkey {
  grid-column: 1 / -1;
}
/* The second step's passkey, before the code: as wide as the boxes under it. */
.passkey-step {
  align-self: stretch;
  justify-content: center;
  gap: var(--space-2);
  min-height: 40px;
}
.scenic .passkey-step {
  min-height: 46px;
}
.logo {
  display: inline-flex;
  width: 16px;
  height: 16px;
}
.logo :deep(svg) {
  width: 100%;
  height: 100%;
}
.or {
  display: flex;
  align-items: center;
  gap: 10px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.or::before,
.or::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--line);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.check {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.check input {
  margin: 1px 0 0;
}
.fine {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The web's human check: drawn, unseen and out of the way, until its dialog opens. */
.human-idle {
  position: fixed;
  width: 0;
  height: 0;
  overflow: hidden;
  opacity: 0;
  pointer-events: none;
}
.human:focus {
  outline: none;
}
.human-box {
  margin-top: var(--space-4);
}
.secret {
  position: relative;
  display: flex;
}
.secret .shiro-input {
  flex: 1;
  padding-right: 44px;
}
.eye {
  position: absolute;
  top: 50%;
  right: 4px;
  transform: translateY(-50%);
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.eye:hover {
  color: var(--ink);
}
.field-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-3);
}
.field-head .link {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: none;
}
.field-head .link:hover {
  color: var(--ink);
  text-decoration: underline;
}
.scenic .fine {
  text-align: center;
}
.scenic .fine.left {
  text-align: start;
}
/* Over the pond (the sign-in page, the signed-out Profile): no island around the form, the
   providers stacked full width and taller. Not `glass`: the sign-in page's scoped `.glass` (its
   frosted pane) reaches this root too, and drew a second pane inside the first. */
.scenic .providers {
  grid-template-columns: minmax(0, 1fr);
}
.scenic .signin {
  gap: 12px;
  padding-bottom: 0;
}
.scenic .signin .shiro-button,
.scenic .shiro-input {
  min-height: 46px;
}
.scenic .or {
  margin: 4px 0;
}
/* Over a scene's glass the providers need an edge of their own. */
.scenic .providers .shiro-button {
  border: 1px solid var(--line-strong);
  background: color-mix(in srgb, var(--sheet) 60%, transparent);
}
.scenic .providers .shiro-button:hover {
  background: var(--sheet-sunken);
}
.waiting {
  align-self: stretch;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  padding-bottom: 18px;
}
.waiting-head {
  display: flex;
  gap: 12px;
  align-items: center;
}
.waiting-head > div {
  flex: 1;
}
.waiting .heron {
  width: 56px;
  height: 54px;
  color: var(--ink);
}
.waiting b {
  display: block;
  font: var(--type-ui-body-strong);
}
.waiting small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The open-inbox button carries the provider's own logo. */
.inbox {
  align-self: stretch;
  justify-content: center;
  gap: var(--space-2);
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
/* The wait, said in one quiet live line with a breathing dot. */
.live {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.live i {
  position: relative;
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--success);
}
.live i::after {
  content: '';
  position: absolute;
  inset: -4px;
  border: 2px solid var(--success);
  border-radius: 50%;
  opacity: 0;
  animation: ping 1.8s ease-out infinite;
}
@keyframes ping {
  0% {
    transform: scale(0.4);
    opacity: 0.7;
  }
  100% {
    transform: scale(1.4);
    opacity: 0;
  }
}
.pairing-line {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  text-wrap: balance;
}
.pairing-line b {
  display: inline;
  font: 500 12px/16px var(--font-mono);
  letter-spacing: 0.08em;
  color: var(--ink-muted);
  white-space: nowrap;
}
.fold,
.ways,
.waiting-foot {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.waiting .link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: color-mix(in srgb, currentColor 35%, transparent);
  text-underline-offset: 3px;
  cursor: pointer;
}
.waiting .link:hover {
  text-decoration-color: currentColor;
}
.waiting .link:disabled {
  color: var(--ink-faint);
  text-decoration: none;
  cursor: default;
}
.ways,
.waiting-foot {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-4);
}
.waiting-foot .link {
  color: var(--ink-muted);
}
/* The code from the email: six boxes, its label above, what happened under it. */
.code-form {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  animation: unfold var(--dur-drawer, 0.2s) var(--ease, ease-out);
}
@keyframes unfold {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
.code-form label {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.code-note {
  min-height: 16px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.code-form .err {
  font: var(--type-ui-meta);
}
@media (prefers-reduced-motion: reduce) {
  .live i::after,
  .code-form {
    animation: none;
  }
}
/* Over the pond the wait stands in the middle of the glass: the heron, what to do, the code. */
.scenic .waiting {
  align-items: stretch;
  gap: var(--space-4);
  padding-bottom: 0;
  text-align: center;
}
.scenic .waiting-head {
  flex-direction: column;
  gap: var(--space-4);
}
.scenic .waiting small {
  font: var(--type-ui-body);
  text-wrap: balance;
}
.scenic .waiting > *,
.scenic .code-form {
  align-self: stretch;
}
.scenic .live,
.scenic .fold,
.scenic .pairing-line,
.scenic .code-note {
  align-self: center;
  justify-content: center;
}
.scenic .code-form {
  align-items: center;
}
.scenic .ways,
.scenic .waiting-foot {
  justify-content: center;
}
.scenic .code {
  justify-content: center;
  gap: 6px;
  margin-top: var(--space-3);
}
.scenic .code span {
  padding: 12px 9px;
  border-radius: var(--radius-card);
}
.scenic .waiting .shiro-button {
  align-self: stretch;
  justify-content: center;
  min-height: 46px;
}
/* The second step: one field, wide enough for a recovery code, and the way on under it. */
.step-input {
  min-height: 46px;
  font: var(--type-ui-heading);
  font-variant-numeric: tabular-nums lining-nums;
  letter-spacing: 0.08em;
  text-align: center;
}
.code-form .shiro-button {
  justify-content: center;
  min-height: 46px;
  /* Clear of the field's focus ring: the form's gap alone puts the button against the field. */
  margin-top: var(--space-2);
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
/* Opening or closing the password: what appears soaks in from a little frost, one after the
   other; what goes leaves at once, so the space it held closes in a single move. */
.soak-enter-active {
  transition:
    opacity var(--dur-drawer) var(--ease),
    transform var(--dur-drawer) var(--ease),
    filter var(--dur-drawer) var(--ease);
}
.fine.soak-enter-active {
  transition-delay: 40ms;
}
.or.soak-enter-active {
  transition-delay: 80ms;
}
.providers.soak-enter-active {
  transition-delay: 120ms;
}
.check.soak-enter-active {
  transition-delay: 160ms;
}
.soak-enter-from {
  opacity: 0;
  transform: translateY(4px);
  filter: blur(3px);
}
.soak-leave-active {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .soak-enter-active,
  .or.soak-enter-active,
  .fine.soak-enter-active,
  .providers.soak-enter-active,
  .check.soak-enter-active {
    transition-delay: 0s;
  }
  .soak-enter-from {
    transform: none;
    filter: none;
  }
}
</style>
