<script setup lang="ts">
import { CloudError, type TwoStepSetup } from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogSteps } from '../../stepMotion'
import { passkeyFailure, quietAfter } from '../../cloud/passkeys'
import { useAccountStore } from '../../stores/account'
import CodeInput from '../base/CodeInput.vue'
import PasskeySettings from './PasskeySettings.vue'
import RecoveryCodes from './RecoveryCodes.vue'

// Settings › Profile, the Sign-in island (account security redesign, picks 1B 2B 3C 4B 5B 6B).
// One island: two-step sign-in as a switch, then a row for each thing that gets the writer past
// it: their passkeys, the authenticator app, the recovery codes. Nothing grows in the list: each
// change opens a small dialog.
//
// - Turning it on with the app is three short steps: scan (the key behind "Can't scan?"), type
//   the code (it turns on at the sixth digit), then the recovery codes on a slip of paper. Where
//   Shiro Cloud lets a passkey be the only second step, an account holding one chooses first.
// - Turning it off, new codes, adding or removing the app ask for the second step: a passkey
//   first where one runs here, a code under "Type a code instead". A session that proved it is
//   the writer a moment ago (Shiro Cloud's `provenUntil`) is asked for none, only to confirm; if
//   Shiro Cloud asks after all, the proof comes back.
// - Support was asked to turn it off: a notice says when, with the one click that keeps it.
const { t, d } = useI18n()
const account = useAccountStore()

type View = 'idle' | 'choose' | 'scan' | 'code' | 'codes' | 'off' | 'renew' | 'appStep' | 'appOff'
const view = ref<View>('idle')
/** How the open step dialog takes the second step: nothing (proven), a passkey, or a code. */
const asking = ref<'proven' | 'passkey' | 'code'>('code')
const setup = ref<TwoStepSetup | null>(null)
/** The setup adds an app to an account on by passkeys alone: no new codes, two steps. */
const adding = ref(false)
const showKey = ref(false)
const codes = ref<string[]>([])
const code = ref('')
const codeField = ref<{ focus: () => void } | HTMLInputElement | null>(null)
const busy = ref(false)
const error = ref<
  null | 'wrong' | 'tooMany' | 'failed' | 'unavailable' | 'passkey' | 'notYet' | 'recovery'
>(null)

const status = computed(() => account.twoStep)
const on = computed(() => status.value?.on ?? !!account.account?.twoStep)
const resetAt = computed(() => status.value?.resetAt ?? account.account?.twoStepResetAt)
/** The account holds a passkey: it is a second step too, and may stand for the code here. */
const hasPasskey = computed(() => (account.account?.passkeys ?? 0) > 0)
const byPasskey = computed(() => hasPasskey.value && account.passkeysShow)
/** On with passkeys alone: no authenticator app, so its codes are recovery codes. */
const passkeyAlone = computed(() => on.value && status.value?.authenticator === false)
/** Off, and Shiro Cloud would turn it on with one of the account's passkeys, which runs here. */
const withPasskey = computed(() => !on.value && !!status.value?.withPasskey && account.passkeysShow)
/** Shiro Cloud says whether an app is set up: the app's row may add or remove it. */
const appKnown = computed(
  () => on.value && hasPasskey.value && typeof status.value?.authenticator === 'boolean',
)
/** The key in fours, as authenticator apps show it. */
const secret = computed(() => setup.value?.secret.replace(/(.{4})/g, '$1 ').trim() ?? '')
/** The QR code as a picture: the SVG Shiro Cloud drew, never put in the page as markup. */
const qr = computed(() =>
  setup.value ? `data:image/svg+xml;utf8,${encodeURIComponent(setup.value.qr)}` : '',
)

// --------------------------------------------------------------------------- the passkeys row
const passkeysOpen = ref(false)
const passkeysAdd = ref(false)
const passkeyList = computed(() => account.passkeyList?.passkeys ?? [])
/** The row shows where this app can add passkeys, or the account holds some to list. */
const passkeysShown = computed(
  () => !!account.passkeyList && (account.passkeysShow || passkeyList.value.length > 0),
)
const passkeysLine = computed(() => {
  const n = passkeyList.value.length
  if (!n)
    return account.passkeysShow
      ? t('settings.account.passkeys.hint')
      : t('settings.account.passkeys.onTheWeb')
  const names = passkeyList.value.map((p) => p.name)
  const shown = names.length > 2 ? [...names.slice(0, 2), '…'] : names
  return `${t('settings.account.passkeys.count', { n }, n)} · ${shown.join(', ')}`
})
function openPasskeys(add: boolean) {
  passkeysAdd.value = add
  passkeysOpen.value = true
}
async function loadPasskeys() {
  if (account.passkeysShow || (account.account?.passkeys ?? 0) > 0) await account.loadPasskeys()
}

onMounted(async () => {
  void account.loadTwoStep()
  await account.checkPasskeys()
  await loadPasskeys()
})
watch(
  () => account.account?.id,
  () => void account.loadTwoStep(),
)
watch(
  () => [account.account?.id, account.account?.passkeys],
  () => void loadPasskeys(),
)
// Whether a passkey alone would turn it on follows the passkeys the account holds. It is asked
// again only of a Shiro Cloud that says so at all: an older one hears nothing new.
watch(
  () => account.account?.passkeys ?? 0,
  () => {
    if (status.value?.withPasskey !== undefined) void account.loadTwoStep()
  },
)

// ------------------------------------------------------------------------------- the dialog
const dialogOpen = computed({
  get: () => view.value !== 'idle',
  set: (open) => {
    if (!open && !busy.value) close()
  },
})
/** Each step of turning it on, counted: three with new codes, two when an app is added. */
const steps = computed(() => (adding.value ? 2 : 3))
const stepAt = computed(() => (view.value === 'scan' ? 1 : view.value === 'code' ? 2 : 3))
/**
 * Each view slides in from the side it is on (the app's key, then its code, then the recovery
 * codes), the dialog easing to its height, and its title rolls into the next (stepMotion.ts).
 */
const viewBody = ref<HTMLElement>()
const titleEl = ref<InstanceType<typeof DialogTitle>>()
const ORDER: Partial<Record<View, number>> = { scan: 1, code: 2, codes: 3 }
useDialogSteps(viewBody, () => view.value, {
  order: (v) => ORDER[v] ?? 0,
  roll: () => titleEl.value?.$el as Element | undefined,
})
const title = computed(() => {
  switch (view.value) {
    case 'choose':
      return t('settings.account.twoStep.chooseTitle')
    case 'scan':
    case 'code':
      return t('settings.account.twoStep.setupTitle')
    case 'codes':
      return t('settings.account.twoStep.codesTitle')
    case 'off':
      return t('settings.account.twoStep.offTitle')
    case 'renew':
      return t('settings.account.twoStep.renewTitle')
    case 'appStep':
      return t('settings.account.twoStep.appStepTitle')
    case 'appOff':
      return t('settings.account.twoStep.appOffTitle')
    default:
      return ''
  }
})

function reason(e: unknown) {
  if (e instanceof CloudError && e.status === 429) return 'tooMany'
  // Where the code typed can only be a recovery code, it is said as one.
  if (e instanceof CloudError && e.code === 'code')
    return passkeyAlone.value && view.value !== 'code' ? 'recovery' : 'wrong'
  if (e instanceof CloudError && e.code === 'not_set_up') return 'unavailable'
  return 'failed'
}
async function focusCode() {
  await nextTick()
  codeField.value?.focus()
}
/** Opens a step that takes the second step: confirmed alone when proven, else a passkey first. */
async function open(next: 'off' | 'renew' | 'appStep' | 'appOff') {
  error.value = null
  code.value = ''
  view.value = next
  asking.value = account.proven() ? 'proven' : byPasskey.value ? 'passkey' : 'code'
  if (asking.value === 'code') await focusCode()
}
function askCode() {
  asking.value = 'code'
  error.value = null
  void focusCode()
}
function close() {
  view.value = 'idle'
  setup.value = null
  adding.value = false
  showKey.value = false
  codes.value = []
  code.value = ''
  error.value = null
}

/** The switch: on opens the way to turn it on, off asks for the second step. */
function toggle() {
  if (on.value) void open('off')
  else if (withPasskey.value) {
    error.value = null
    view.value = 'choose'
  } else void start()
}
/** Turning it on with the app: its secret, then the scan. */
async function start() {
  error.value = null
  busy.value = true
  try {
    setup.value = await account.setUpTwoStep()
    adding.value = false
    view.value = 'scan'
  } catch (e) {
    error.value = reason(e)
  } finally {
    busy.value = false
  }
}
async function toCode() {
  error.value = null
  code.value = ''
  view.value = 'code'
  await focusCode()
}
/**
 * The authenticator's code turned it on, or added the app to an account already on: the
 * recovery codes that came back are shown once; with none, the dialog closes.
 */
function turnedOn(given: string[]) {
  codes.value = given
  if (given.length) view.value = 'codes'
  else close()
}
/** The code typed, sent to what the open view asks for. */
async function submit(typed = code.value) {
  if (busy.value || !typed.trim()) return
  error.value = null
  busy.value = true
  try {
    await withStep(typed)
  } catch (e) {
    error.value = reason(e)
    code.value = ''
    await focusCode()
  } finally {
    busy.value = false
  }
}
/** What the open view does, with the step given: a code, a passkey, or nothing when proven. */
async function withStep(step: string | { passkey: true } | { proven: true }) {
  switch (view.value) {
    case 'code':
      turnedOn(await account.turnOnTwoStep(step as string))
      return
    case 'renew':
      codes.value = await account.renewRecoveryCodes(step)
      view.value = 'codes'
      return
    case 'off':
      await account.turnOffTwoStep(step)
      close()
      return
    case 'appStep':
      setup.value = await account.setUpTwoStep(step)
      adding.value = true
      view.value = 'scan'
      return
    case 'appOff':
      await account.removeAuthenticator(step)
      close()
      return
  }
}
/** Proven a moment ago: the step goes with nothing. Asked after all, the proof comes back. */
async function confirmProven() {
  if (busy.value) return
  error.value = null
  busy.value = true
  try {
    await withStep({ proven: true })
  } catch (e) {
    if (
      e instanceof CloudError &&
      ((e.status === 400 && e.code === 'code') || (e.status === 403 && e.code === 'proof'))
    ) {
      account.provenOver()
      asking.value = byPasskey.value ? 'passkey' : 'code'
      if (asking.value === 'code') await focusCode()
    } else error.value = reason(e)
  } finally {
    busy.value = false
  }
}
/** The step with one of the account's passkeys: its sheet, then the same. */
async function withPasskeyStep() {
  if (busy.value) return
  error.value = null
  busy.value = true
  const started = Date.now()
  try {
    await withStep({ passkey: true })
  } catch (e) {
    await passkeyRefused(e, started)
  } finally {
    busy.value = false
  }
}
/** Turns it on with one of the account's passkeys alone: its sheet, then the recovery codes. */
async function turnOnWithPasskey() {
  if (busy.value) return
  error.value = null
  busy.value = true
  const started = Date.now()
  try {
    codes.value = await account.turnOnTwoStep({ passkey: true })
    view.value = 'codes'
  } catch (e) {
    if (e instanceof CloudError && e.status === 409 && e.code === 'not_yet') {
      // Shiro Cloud no longer lets a passkey be the only second step: the app is what is left.
      await account.loadTwoStep()
      close()
      error.value = 'notYet'
    } else await passkeyRefused(e, started)
  } finally {
    busy.value = false
  }
}
/** What a step with a passkey ran into: its sheet, or Shiro Cloud. */
async function passkeyRefused(e: unknown, started: number) {
  const why = passkeyFailure(e)
  // A sheet closed says nothing; one that waited long and failed says so quietly.
  if (why === 'aborted' || (why === 'notAllowed' && !quietAfter(started))) return
  if (why === 'notAllowed') error.value = 'failed'
  else if (e instanceof CloudError && e.status === 409 && e.code === 'none') {
    // The account no longer holds a passkey (removed on another device): the code is left.
    await account.passkeysChanged()
    await account.loadTwoStep()
    askCode()
  } else if (why || (e instanceof CloudError && e.code === 'passkey')) error.value = 'passkey'
  else error.value = reason(e)
}
async function keep() {
  busy.value = true
  try {
    await account.keepTwoStep()
  } catch (e) {
    error.value = reason(e)
  } finally {
    busy.value = false
  }
}

/** What the step's code field is for. */
const codeLabel = computed(() =>
  passkeyAlone.value
    ? t('settings.account.twoStep.stepRecovery')
    : t('settings.account.twoStep.stepCode'),
)
/** What the step does, said once it needs no proof. */
const provenText = computed(() => {
  switch (view.value) {
    case 'off':
      return t('settings.account.twoStep.offProven')
    case 'renew':
      return t('settings.account.twoStep.renewProven')
    case 'appOff':
      return t('settings.account.twoStep.appOffProven')
    default:
      return t('settings.account.twoStep.appStepProven')
  }
})
const goLabel = computed(() =>
  view.value === 'off'
    ? t('settings.account.twoStep.turnOff')
    : view.value === 'appOff'
      ? t('settings.account.twoStep.appRemove')
      : t('settings.account.twoStep.go'),
)
const danger = computed(() => view.value === 'off' || view.value === 'appOff')
const errorText = computed(() => {
  switch (error.value) {
    case null:
      return ''
    case 'passkey':
      return t('settings.account.passkeys.failed')
    case 'recovery':
      return t('settings.account.errors.secondRecovery')
    default:
      return t(`settings.account.twoStep.${error.value}`)
  }
})
</script>

<template>
  <section class="shiro-island two-step" data-testid="two-step">
    <h3 class="t-section-title">{{ t('settings.account.twoStep.island') }}</h3>
    <!-- Support was asked to turn it off: when, and the click that keeps it. -->
    <div v-if="on && resetAt" class="notice" role="status" data-testid="two-step-reset">
      <div>
        <b>{{ t('settings.account.twoStep.reset', { date: d(new Date(resetAt), 'day') }) }}</b>
        <small>{{ t('settings.account.twoStep.resetHint') }}</small>
      </div>
      <button
        type="button"
        class="action primary"
        :disabled="busy"
        data-testid="two-step-keep"
        @click="keep"
      >
        {{ t('settings.account.twoStep.keep') }}
      </button>
    </div>

    <div class="row">
      <div>
        <b>{{ t('settings.account.twoStep.title') }}</b>
        <small v-if="on && status?.since" data-testid="two-step-on">{{
          passkeyAlone
            ? t('settings.account.twoStep.onHintPasskey', {
                date: d(new Date(status.since), 'day'),
              })
            : t('settings.account.twoStep.onHint', { date: d(new Date(status.since), 'day') })
        }}</small>
        <small v-else-if="account.unconfirmed">{{
          t('settings.account.twoStep.unconfirmed')
        }}</small>
        <small v-else-if="!on">{{
          withPasskey
            ? t('settings.account.twoStep.offHintPasskey')
            : t('settings.account.twoStep.offHint')
        }}</small>
      </div>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="on"
        :aria-label="t('settings.account.twoStep.title')"
        :disabled="busy || (!on && account.unconfirmed)"
        :data-testid="on ? 'two-step-turn-off' : 'two-step-turn-on'"
        @click="toggle"
      />
    </div>

    <div v-if="passkeysShown" class="row" data-testid="two-step-passkeys">
      <div>
        <b>{{ t('settings.account.passkeys.title') }}</b>
        <small>{{ passkeysLine }}</small>
      </div>
      <button
        v-if="passkeyList.length || !account.passkeysShow"
        type="button"
        class="action"
        data-testid="two-step-passkeys-manage"
        @click="openPasskeys(false)"
      >
        {{ t('settings.account.passkeys.manage') }}
      </button>
      <button
        v-else
        type="button"
        class="action"
        :disabled="account.unconfirmed"
        data-testid="two-step-passkeys-add"
        @click="openPasskeys(true)"
      >
        {{ t('settings.account.passkeys.add') }}
      </button>
    </div>

    <!-- The authenticator app: set up to turn two-step on, or added and removed beside passkeys. -->
    <div class="row" data-testid="two-step-app">
      <div>
        <b>{{ t('settings.account.twoStep.app') }}</b>
        <small>{{
          !on
            ? t('settings.account.twoStep.appUnset')
            : passkeyAlone
              ? t('settings.account.twoStep.appNone')
              : hasPasskey
                ? t('settings.account.twoStep.appOn')
                : t('settings.account.twoStep.appOnly')
        }}</small>
      </div>
      <button
        v-if="!on"
        type="button"
        class="action"
        :disabled="busy || account.unconfirmed"
        data-testid="two-step-app-setup"
        @click="start"
      >
        {{ t('settings.account.twoStep.setUp') }}
      </button>
      <button
        v-else-if="appKnown && passkeyAlone"
        type="button"
        class="action"
        data-testid="two-step-app-add"
        @click="open('appStep')"
      >
        {{ t('settings.account.twoStep.appAdd') }}
      </button>
      <button
        v-else-if="appKnown"
        type="button"
        class="action danger"
        data-testid="two-step-app-remove"
        @click="open('appOff')"
      >
        {{ t('settings.account.twoStep.appRemove') }}
      </button>
    </div>

    <div v-if="on && status" class="row">
      <div>
        <b>{{ t('settings.account.twoStep.recovery') }}</b>
        <small data-testid="two-step-left">{{
          t(
            'settings.account.twoStep.recoveryLeft',
            { n: status.recoveryLeft ?? 0 },
            status.recoveryLeft ?? 0,
          )
        }}</small>
      </div>
      <button type="button" class="action" data-testid="two-step-renew" @click="open('renew')">
        {{ t('settings.account.twoStep.newCodes') }}
      </button>
    </div>

    <p v-if="error && view === 'idle'" class="err" role="alert" data-testid="two-step-error">
      {{ errorText }}
    </p>

    <PasskeySettings v-model:open="passkeysOpen" :adding="passkeysAdd" />

    <DialogRoot v-model:open="dialogOpen">
      <DialogPortal>
        <DialogOverlay class="shiro-overlay" />
        <DialogContent class="shiro-dialog two-step-dialog" :aria-describedby="undefined">
          <DialogTitle ref="titleEl" class="shiro-dialog-title">{{ title }}</DialogTitle>

          <!-- The view, in one place: it slides to the next (stepMotion.ts). -->
          <div ref="viewBody" class="step-body">
            <!-- Off, with a passkey: the passkeys alone, or the app. -->
            <div v-if="view === 'choose'" class="body">
              <p class="shiro-dialog-text">{{ t('settings.account.twoStep.offHintPasskey') }}</p>
              <button
                type="button"
                class="shiro-button primary wide"
                :disabled="busy"
                data-testid="two-step-turn-on-passkey"
                @click="turnOnWithPasskey"
              >
                {{ t('settings.account.twoStep.turnOnPasskey') }}
              </button>
              <button
                type="button"
                class="shiro-button wide"
                :disabled="busy"
                data-testid="two-step-turn-on-app"
                @click="start"
              >
                {{ t('settings.account.twoStep.turnOnApp') }}
              </button>
            </div>

            <!-- Step 1: the key for the app, as a QR code, and as text for an app that cannot scan. -->
            <div v-else-if="view === 'scan' && setup" class="body">
              <p class="steps" data-testid="two-step-steps">
                {{ t('settings.account.twoStep.stepOf', { n: stepAt, total: steps }) }}
              </p>
              <div class="scan">
                <img :src="qr" :alt="t('settings.account.twoStep.scan')" width="176" height="176" />
                <div>
                  <b>{{ t('settings.account.twoStep.scan') }}</b>
                  <small>{{ t('settings.account.twoStep.scanHint') }}</small>
                  <code v-if="showKey" data-testid="two-step-secret">{{ secret }}</code>
                  <button
                    v-else
                    type="button"
                    class="link"
                    data-testid="two-step-show-key"
                    @click="showKey = true"
                  >
                    {{ t('settings.account.twoStep.cantScan') }}
                  </button>
                </div>
              </div>
              <div class="shiro-dialog-actions">
                <button type="button" class="shiro-button" @click="close">
                  {{ t('settings.account.twoStep.cancel') }}
                </button>
                <button
                  type="button"
                  class="shiro-button primary"
                  data-testid="two-step-next"
                  @click="toCode"
                >
                  {{ t('settings.account.twoStep.next') }}
                </button>
              </div>
            </div>

            <!-- Step 2: the code from the app; the sixth digit turns it on. -->
            <form v-else-if="view === 'code'" class="body" @submit.prevent="submit()">
              <p class="steps">
                {{ t('settings.account.twoStep.stepOf', { n: stepAt, total: steps }) }}
              </p>
              <p class="shiro-dialog-text">
                {{
                  adding
                    ? t('settings.account.twoStep.typeCodeAdd')
                    : t('settings.account.twoStep.typeCodeOn')
                }}
              </p>
              <CodeInput
                ref="codeField"
                v-model="code"
                :label="t('settings.account.twoStep.code')"
                :invalid="error === 'wrong'"
                :busy="busy"
                test-id="two-step-code"
                @update:model-value="error = error === 'wrong' ? null : error"
                @complete="submit"
              />
              <p v-if="error" class="err" role="alert" data-testid="two-step-error">
                {{ errorText }}
              </p>
              <div class="shiro-dialog-actions">
                <button type="button" class="shiro-button" @click="view = 'scan'">
                  {{ t('settings.account.twoStep.back') }}
                </button>
              </div>
            </form>

            <!-- Step 3, and new codes: the slip, shown once. -->
            <div v-else-if="view === 'codes'" class="body">
              <p v-if="!adding && setup" class="steps">
                {{ t('settings.account.twoStep.stepOf', { n: 3, total: 3 }) }}
              </p>
              <RecoveryCodes :codes="codes" @done="close" />
            </div>

            <!-- Off, new codes, adding or removing the app: the second step, unless just proven. -->
            <form v-else class="body" @submit.prevent="submit()">
              <template v-if="asking === 'proven'">
                <p class="shiro-dialog-text">{{ provenText }}</p>
              </template>
              <template v-else-if="asking === 'passkey'">
                <p class="shiro-dialog-text">{{ t('settings.account.twoStep.proveFirst') }}</p>
                <button
                  type="button"
                  class="shiro-button primary wide"
                  :disabled="busy"
                  data-testid="two-step-passkey-go"
                  @click="withPasskeyStep"
                >
                  {{ t('settings.account.secondPasskey') }}
                </button>
                <button
                  type="button"
                  class="link center"
                  data-testid="two-step-code-instead"
                  @click="askCode"
                >
                  {{ t('settings.account.twoStep.codeInstead') }}
                </button>
              </template>
              <template v-else>
                <label class="field">
                  <span>{{ codeLabel }}</span>
                  <input
                    ref="codeField"
                    v-model="code"
                    class="shiro-input code"
                    type="text"
                    autocomplete="one-time-code"
                    autocapitalize="none"
                    spellcheck="false"
                    maxlength="16"
                    required
                    data-testid="two-step-code"
                  />
                </label>
                <button
                  v-if="byPasskey"
                  type="button"
                  class="link"
                  data-testid="two-step-passkey-instead"
                  @click="asking = 'passkey'"
                >
                  {{ t('settings.account.twoStep.passkeyInstead') }}
                </button>
              </template>
              <p v-if="error" class="err" role="alert" data-testid="two-step-error">
                {{ errorText }}
              </p>
              <div class="shiro-dialog-actions">
                <button type="button" class="shiro-button" @click="close">
                  {{ t('settings.account.twoStep.cancel') }}
                </button>
                <button
                  v-if="asking === 'proven'"
                  type="button"
                  class="shiro-button"
                  :class="danger ? 'danger' : 'primary'"
                  :disabled="busy"
                  data-testid="two-step-confirm"
                  @click="confirmProven"
                >
                  {{ goLabel }}
                </button>
                <button
                  v-else-if="asking === 'code'"
                  type="submit"
                  class="shiro-button"
                  :class="danger ? 'danger' : 'primary'"
                  :disabled="busy"
                  data-testid="two-step-confirm"
                >
                  {{ goLabel }}
                </button>
              </div>
            </form>
          </div>

          <p
            v-if="error && view === 'choose'"
            class="err"
            role="alert"
            data-testid="two-step-error"
          >
            {{ errorText }}
          </p>
        </DialogContent>
      </DialogPortal>
    </DialogRoot>
  </section>
</template>

<style scoped>
/* The view's parts sit in the dialog as before: the wrapper is only there to move them. */
.step-body {
  display: contents;
}
.two-step small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.action:disabled,
.switch:disabled {
  opacity: 0.5;
  cursor: default;
}
.notice {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  margin-bottom: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.notice > div {
  flex: 1;
}
.notice b {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>

<style>
/* The dialog is portalled out of the island: its own parts, unscoped, under its class. */
/* The dialog itself takes focus when a step's field goes: no ring round the whole card. */
.two-step-dialog:focus-visible {
  outline: none;
}
.two-step-dialog .body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.two-step-dialog .body > .shiro-dialog-actions {
  margin-top: var(--space-2);
}
.two-step-dialog .steps {
  margin: calc(-1 * var(--space-3)) 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.two-step-dialog .wide {
  width: 100%;
  justify-content: center;
}
.two-step-dialog .scan {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  align-items: center;
}
/* The code is read by a camera: Shiro Cloud draws it dark on white, whatever the theme. */
.two-step-dialog .scan img {
  border-radius: var(--radius-md);
  box-shadow: 0 0 0 1px var(--edge);
}
.two-step-dialog .scan > div {
  flex: 1 1 180px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
}
.two-step-dialog .scan b {
  font: var(--type-ui-body-strong);
}
.two-step-dialog .scan small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.two-step-dialog .scan code {
  font: var(--type-ui-body);
  font-family: var(--font-mono);
  color: var(--ink);
  overflow-wrap: anywhere;
  user-select: all;
}
.two-step-dialog .field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.two-step-dialog .field .code {
  max-width: 22ch;
  font-variant-numeric: tabular-nums lining-nums;
  letter-spacing: 0.08em;
}
.two-step-dialog .link {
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
.two-step-dialog .link.center {
  align-self: center;
}
.two-step-dialog .link:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.two-step-dialog .err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>
