<script setup lang="ts">
import {
  CloudError,
  PASSKEY_NAME_MAX,
  type PasskeyCreationOptions,
  type PasskeyInfo,
} from '@shiro/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { passkeyFailure } from '../../cloud/passkeys'
import { useAccountStore } from '../../stores/account'
import ProveStep from './ProveStep.vue'
import { proofReason, proofText, type ProofAnswer, type ProofGiven } from './proof'

// Settings › Profile, Passkeys: the dialog the Sign-in island's Passkeys row opens (account
// security redesign, picks 1B 2B 4B 5B). Each passkey is a row: its name, synced or on this device
// only, when and in which app it was added, when it was last used, Rename and Remove. Adding one
// asks the writer to confirm it is them first: one of their passkeys where one runs here, a code
// under a link; nothing at all when this session proved it a moment ago (Shiro Cloud's
// `provenUntil`). Then the browser makes it, from a press of its own, and the name Shiro gave it
// is offered to keep or change. Removing one only asks. An app that cannot make passkeys (the
// desktop app, the phones in phase 1) lists and removes them, and points to Shiro on the web.
const open = defineModel<boolean>('open', { required: true })
/** Opened to add one at once, from the row of an account that holds none. */
const props = defineProps<{ adding?: boolean }>()
const { t, d } = useI18n()
const account = useAccountStore()
const backend = useBackend()

/** Where passkeys are added from an app that cannot make them: Settings › Profile on the web. */
const ON_THE_WEB = 'https://app.meetshiro.com/#/settings/profile'

type View = 'idle' | 'prove' | 'name' | 'remove'
const view = ref<View>('idle')
const busy = ref(false)
const error = ref<
  null | 'failed' | 'already' | 'unconfirmed' | 'tooMany' | 'most' | 'offline' | 'last'
>(null)

const list = computed(() => account.passkeyList)
const passkeys = computed(() => list.value?.passkeys ?? [])
const full = computed(() => !!list.value && passkeys.value.length >= list.value.most)
const canAdd = computed(() => account.passkeysShow && !full.value)
/**
 * Two-step sign-in is on with this account's passkeys alone, and only one is left: Shiro Cloud
 * keeps it until two-step sign-in is off, so it is not offered to remove.
 */
const lastLock = computed(
  () =>
    !!account.twoStep?.on && account.twoStep.authenticator === false && passkeys.value.length === 1,
)

/** Opened straight onto adding one: cancelling it closes the dialog, not back to a list. */
let direct = false

// -------------------------------------------------------------------------------- adding one
/**
 * The options to make the passkey, once the proof was taken: a sheet the writer closed opens
 * again from here, without a second proof, while they last.
 */
const hold = ref<{ options?: PasskeyCreationOptions }>({})
const proven = computed(() => !!hold.value.options)
/** This session proved it is the writer a moment ago: adding one asks no proof. */
const sessionProven = ref(false)
/** Where a code is a proof, it is a recovery code: the account has no authenticator app. */
const recoveryProof = computed(() => !!account.account?.twoStep && !account.twoStepApp)

/** What Shiro Cloud's refusal says to the writer, when it is not one a step handles itself. */
function reason(e: unknown): typeof error.value {
  if (e instanceof CloudError && e.status === 409 && e.code === 'exists') return 'already'
  return proofReason(e)
}

function startAdding() {
  error.value = null
  hold.value = {}
  sessionProven.value = account.proven()
  view.value = 'prove'
}

/** When the browser's sheet was asked for, to tell one that never showed from one closed. */
let sheetAt = 0
/**
 * The proof, which holds the options; then, on the press that follows, the browser's sheet and
 * the name. Null once the proof was taken.
 */
async function add(given: ProofGiven | null) {
  if (!given) sheetAt = Date.now()
  const info = await account.addPasskey(given ?? { passkey: true }, hold.value)
  if (info) showName(info)
}
/** What adding one ran into that is this screen's own: the sheet that makes it, or Shiro Cloud. */
async function refused(
  e: unknown,
  given: ProofGiven | null,
  from: 'send' | 'give',
): Promise<ProofAnswer> {
  if (from === 'send') return undefined
  const why = passkeyFailure(e)
  if (why === 'exists') return { say: t('settings.account.passkeys.already') }
  // The sheet that makes it came back empty: never in silence, since a sheet the browser did not
  // show looks like a button that does nothing. Back within moments, it most likely never showed.
  if (!given && (why === 'notAllowed' || why === 'aborted' || why === 'failed'))
    return {
      say: t(
        Date.now() - sheetAt < 2000
          ? 'settings.account.passkeys.notOpened'
          : 'settings.account.passkeys.notMade',
      ),
    }
  if (!(e instanceof CloudError)) return undefined
  if (e.status === 409 && e.code === 'exists')
    return { say: t('settings.account.passkeys.already') }
  if (e.status === 409 && e.code === 'most') {
    // The account reached the most it can hold meanwhile, on another device.
    await account.loadPasskeys()
    close()
    if (!full.value) error.value = 'most'
    return { say: null }
  }
  // The options were spent (the proof was used, or the email could not go): the proof is asked
  // again, and an emailed code went with them.
  if (e.status === 503 && e.code === 'mail')
    return { say: t('settings.account.passkeys.mail'), again: true }
  if (e.status === 400 && e.code === 'passkey')
    return { say: t('settings.account.passkeys.failed'), again: true }
  return undefined
}

// --------------------------------------------------------------------------------- naming one
/** The passkey just added, or the one being renamed, and the name typed for it. */
const naming = ref<PasskeyInfo | null>(null)
const name = ref('')
const nameField = ref<HTMLInputElement | null>(null)
async function showName(info: PasskeyInfo) {
  hold.value = {}
  naming.value = info
  name.value = info.name
  view.value = 'name'
  await nextTick()
  nameField.value?.select()
}
function rename(p: PasskeyInfo) {
  error.value = null
  void showName(p)
}
async function saveName() {
  const p = naming.value
  if (!p || busy.value) return
  const next = name.value.trim().slice(0, PASSKEY_NAME_MAX)
  if (!next || next === p.name) return close()
  busy.value = true
  error.value = null
  try {
    await account.renamePasskey(p.id, next)
    close()
  } catch (e) {
    if (!gone(e)) error.value = reason(e)
    else {
      await account.loadPasskeys()
      close()
    }
  } finally {
    busy.value = false
  }
}

/** The passkey is no longer on the account (404): removed meanwhile, on another device. */
const gone = (e: unknown) => e instanceof CloudError && e.status === 404 && e.code === 'passkey'

// ------------------------------------------------------------------------------- removing one
const removing = ref<PasskeyInfo | null>(null)
function askRemove(p: PasskeyInfo) {
  error.value = null
  removing.value = p
  view.value = 'remove'
}
async function remove() {
  const p = removing.value
  if (!p || busy.value) return
  busy.value = true
  error.value = null
  try {
    await account.removePasskey(p.id)
    close()
  } catch (e) {
    if (e instanceof CloudError && e.status === 409 && e.code === 'last') {
      // Two-step sign-in is on with this passkey alone: it is turned off first.
      await account.loadTwoStep()
      close()
      error.value = 'last'
    }
    // Removed already, on another device: the list shows it gone.
    else if (!gone(e)) error.value = reason(e)
    else {
      await account.loadPasskeys()
      close()
    }
  } finally {
    busy.value = false
  }
}

/** Cancel in a step: back to the list, or shut, when the dialog opened onto it. */
function cancel() {
  if (direct && view.value === 'prove') open.value = false
  else close()
}
function close() {
  view.value = 'idle'
  naming.value = null
  removing.value = null
  hold.value = {}
  error.value = null
}

function openWeb() {
  if (backend.openExternal) backend.openExternal(ON_THE_WEB)
  else window.open(ON_THE_WEB, '_blank', 'noopener')
}

const day = (iso: string) => d(new Date(iso), 'day')

/** What went wrong, in the words the other screens use for the same thing. */
const errorText = computed(() => {
  switch (error.value) {
    case null:
      return ''
    case 'most':
      return t('settings.account.passkeys.most', { n: list.value?.most ?? passkeys.value.length })
    case 'already':
    case 'last':
      return t(`settings.account.passkeys.${error.value}`)
    default:
      return proofText(t, error.value)
  }
})

/** Opened: the list fresh, or straight onto adding one (`direct`, whose Cancel closes it). */
watch(
  open,
  async (now) => {
    if (!now) return
    close()
    direct = !!props.adding
    if (direct && canAdd.value) startAdding()
    // Whether this app makes passkeys, asked once (the island asked already), then the list.
    await account.checkPasskeys()
    await account.loadPasskeys()
  },
  { immediate: true },
)
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog passkeys-dialog"
        :aria-describedby="undefined"
        data-testid="passkeys"
      >
        <DialogTitle class="shiro-dialog-title">{{
          view === 'prove'
            ? t('settings.account.passkeys.add')
            : view === 'name'
              ? t('settings.account.passkeys.nameTitle')
              : view === 'remove'
                ? t('settings.account.passkeys.removeTitle')
                : t('settings.account.passkeys.title')
        }}</DialogTitle>

        <template v-if="view === 'idle'">
          <p v-if="!account.passkeysShow" class="shiro-dialog-text">
            {{ t('settings.account.passkeys.onTheWeb') }}
          </p>
          <p v-else-if="account.unconfirmed" class="shiro-dialog-text">
            {{ t('settings.account.passkeys.unconfirmed') }}
          </p>
          <p v-else-if="full" class="shiro-dialog-text" data-testid="passkeys-most">
            {{ t('settings.account.passkeys.most', { n: list?.most ?? passkeys.length }) }}
          </p>
          <p v-else-if="!passkeys.length" class="shiro-dialog-text">
            {{ t('settings.account.passkeys.hint') }}
          </p>

          <ul v-if="passkeys.length" class="list">
            <li v-for="p in passkeys" :key="p.id" class="passkey" data-testid="passkey-row">
              <div class="what">
                <b :id="`passkey-${p.id}`" data-testid="passkey-name">{{ p.name }}</b>
                <small>{{
                  [
                    p.synced
                      ? t('settings.account.passkeys.synced')
                      : t('settings.account.passkeys.thisDevice'),
                    p.lastUsedAt
                      ? t('settings.account.passkeys.lastUsed', { date: day(p.lastUsedAt) })
                      : t('settings.account.passkeys.neverUsed'),
                  ].join(' · ')
                }}</small>
                <small>{{
                  t('settings.account.passkeys.added', {
                    date: day(p.createdAt),
                    app: t(`settings.account.passkeys.apps.${p.createdOn}`),
                  })
                }}</small>
                <small v-if="lastLock" data-testid="passkey-last">{{
                  t('settings.account.passkeys.last')
                }}</small>
              </div>
              <div class="buttons">
                <button
                  type="button"
                  class="action"
                  :aria-describedby="`passkey-${p.id}`"
                  data-testid="passkey-rename"
                  @click="rename(p)"
                >
                  {{ t('settings.account.passkeys.rename') }}
                </button>
                <button
                  v-if="!lastLock"
                  type="button"
                  class="action danger"
                  :aria-describedby="`passkey-${p.id}`"
                  data-testid="passkey-remove"
                  @click="askRemove(p)"
                >
                  {{ t('settings.account.passkeys.remove') }}
                </button>
              </div>
            </li>
          </ul>

          <p v-if="error" class="err" role="alert" data-testid="passkeys-error">{{ errorText }}</p>
          <div class="shiro-dialog-actions">
            <button
              v-if="!account.passkeysShow && !backend.store"
              type="button"
              class="shiro-button"
              data-testid="passkeys-web"
              @click="openWeb"
            >
              {{ t('settings.account.passkeys.openWeb') }}
            </button>
            <button
              v-else-if="canAdd"
              type="button"
              class="shiro-button"
              :disabled="busy || account.unconfirmed"
              data-testid="passkeys-add"
              @click="startAdding"
            >
              {{ t('settings.account.passkeys.add') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              data-testid="passkeys-done"
              @click="open = false"
            >
              {{ t('settings.account.twoStep.done') }}
            </button>
          </div>
        </template>

        <!-- Adding one: the writer confirms it is them, then the browser makes it on a press. -->
        <div v-else-if="view === 'prove'" class="step" data-testid="passkeys-prove">
          <p v-if="!proven && !sessionProven" class="shiro-dialog-text">
            {{ t('settings.account.passkeys.proveLead') }}
          </p>
          <ProveStep
            bare
            :proofs="list?.proofs ?? []"
            :done="proven"
            :proven="sessionProven"
            :recovery="recoveryProof"
            test-id="passkeys"
            :give="add"
            :send="account.sendPasskeyCode"
            :reload="account.passkeysChanged"
            :refused="refused"
          >
            <!-- The proof was taken: the browser's sheet, on this press. -->
            <template #default="{ again, busy: making }">
              <p class="shiro-dialog-text">{{ t('settings.account.passkeys.ready') }}</p>
              <button
                type="button"
                class="shiro-button primary wide"
                :disabled="making"
                data-testid="passkeys-create"
                @click="again()"
              >
                {{ t('settings.account.passkeys.create') }}
              </button>
            </template>
          </ProveStep>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="cancel">
              {{ t('settings.account.passkeys.cancel') }}
            </button>
          </div>
        </div>

        <!-- Just added, or renamed: the name Shiro gave it, to keep or change. -->
        <form v-else-if="view === 'name' && naming" class="step" @submit.prevent="saveName">
          <label class="shiro-field">
            {{ t('settings.account.passkeys.nameLabel') }}
            <input
              ref="nameField"
              v-model="name"
              class="shiro-input"
              type="text"
              autocomplete="off"
              spellcheck="false"
              :maxlength="PASSKEY_NAME_MAX"
              required
              data-testid="passkey-name-input"
            />
          </label>
          <p v-if="error" class="err" role="alert" data-testid="passkeys-error">{{ errorText }}</p>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="close">
              {{ t('settings.account.passkeys.cancel') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="busy"
              data-testid="passkey-save"
            >
              {{ t('settings.account.passkeys.save') }}
            </button>
          </div>
        </form>

        <!-- Removing one asks first; the devices it signed in stay signed in. -->
        <div v-else-if="view === 'remove' && removing" class="step" data-testid="passkeys-remove">
          <p class="shiro-dialog-text">
            {{ t('settings.account.passkeys.removeConfirm', { name: removing.name }) }}
          </p>
          <p v-if="error" class="err" role="alert" data-testid="passkeys-error">{{ errorText }}</p>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="close">
              {{ t('settings.account.passkeys.cancel') }}
            </button>
            <button
              type="button"
              class="shiro-button danger"
              :disabled="busy"
              data-testid="passkey-remove-confirm"
              @click="remove"
            >
              {{ t('settings.account.passkeys.remove') }}
            </button>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* The dialog is portalled out of the island: its parts, unscoped, under its class. */
.passkeys-dialog {
  width: min(520px, calc(100 * var(--vw) - 32px));
}
.passkeys-dialog small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.passkeys-dialog .list {
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}
.passkeys-dialog .passkey {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  padding: 10px 0;
  border-top: 1px solid var(--line);
}
.passkeys-dialog .passkey:first-child {
  border-top: 0;
}
.passkeys-dialog .what {
  flex: 1 1 220px;
  min-width: 0;
}
.passkeys-dialog .what b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.passkeys-dialog .step {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.passkeys-dialog .step > .shiro-dialog-actions {
  margin-top: var(--space-2);
}
.passkeys-dialog .wide {
  width: 100%;
  justify-content: center;
}
.passkeys-dialog .buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.passkeys-dialog .err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-body);
}
</style>
