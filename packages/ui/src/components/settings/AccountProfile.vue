<script setup lang="ts">
import { CloudError, passwordStrength, type SharedOwnedProject } from '@shiro/core'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import SettingsTitle from './SettingsTitle.vue'
import { useSignInMode } from '../../composables/useSignInMode'
import { usePlatform } from '../../platform'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useAccountPhotoStore } from '../../stores/accountPhoto'
import type { PhotoError } from '../../stores/pennames'
import AccountFace from '../base/AccountFace.vue'
import { Cloud, Laptop, MonitorSmartphone, RefreshCw } from 'lucide-vue-next'
import ConfirmDialog from '../base/ConfirmDialog.vue'
import InboxAddress from './InboxAddress.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import SnowPond from '../base/SnowPond.vue'
import SecretInput from '../SecretInput.vue'
import PasswordMeter from './PasswordMeter.vue'
import SignInModeSwitch from './SignInModeSwitch.vue'
import SignInPanel from './SignInPanel.vue'
import SignInTerms from './SignInTerms.vue'
import ProveStep from './ProveStep.vue'
import type { ProofAnswer, ProofGiven } from './proof'
import TwoStepSettings from './TwoStepSettings.vue'

// Settings › Profile: signed out, the sign-in page's look: the heron's pond in its first snow with
// one pane of glass on it, "Create your account" or "Welcome back" across the top, the ways in on
// the left (Google, Apple, a magic link or a password) and what a free
// account gives a writer on the right, with the sign-in page's switch between the two modes under
// the glass. Signed in, the same pond with one sheet of glass on it holding the account with its
// newsletter choice, devices, Offline mode, sign out and deleting the account. Accounts are
// optional on desktop.
const PERKS = [
  { key: 'devices', icon: MonitorSmartphone },
  { key: 'sync', icon: RefreshCw },
  { key: 'space', icon: Cloud },
  { key: 'local', icon: Laptop },
] as const

const { t, d } = useI18n()
const account = useAccountStore()
// The web app needs an account to open at all; on desktop the account adds cloud projects beside
// the ones on the computer.
const web = usePlatform().kind === 'web'
const { mode, words, toggle, onPassword } = useSignInMode()
/** Words on their way out are no longer read, so the heading names only the new mode. */
function quiet(el: Element) {
  el.setAttribute('aria-hidden', 'true')
}
onMounted(async () => {
  await account.restore()
  await account.loadDevices()
})

const name = ref('')
watch(
  () => account.account?.name,
  (n) => (name.value = n ?? ''),
  { immediate: true },
)
// The picture, in place of the initials everywhere the account shows: chosen from a file, or
// dropped on the face; the middle square is kept.
const photo = useAccountPhotoStore()
const photoInput = ref<HTMLInputElement>()
const photoError = ref<PhotoError | null>(null)
const photoOver = ref(false)
async function takePhoto(file: File | undefined) {
  photoOver.value = false
  if (!file) return
  photoError.value = await photo.set(new Uint8Array(await file.arrayBuffer()))
}
function pickPhoto(e: Event) {
  const input = e.target as HTMLInputElement
  void takePhoto(input.files?.[0])
  input.value = ''
}
async function removePhoto() {
  photoError.value = (await photo.remove()) ? null : 'save'
}

function saveName() {
  if (name.value.trim() && name.value !== account.account?.name)
    void account.update({ name: name.value.trim() })
}

// The password: added beside the email's link, or changed (the current one asked first). A
// forgotten one is chosen again from the sign-in form, with the email. A first password is a
// lasting way in: where Shiro Cloud asks for it, the writer confirms it is them before it is set,
// as adding a passkey does. It is sent once without a proof, so a server that wants none (the
// release before) sets it at once, and the proof is asked only when Shiro Cloud says so.
const pwOpen = ref(false)
const pwBusy = ref(false)
const pwCurrent = ref('')
const pwNew = ref('')
const pwSaved = ref(false)
/** Shiro Cloud wants a fresh proof before it sets this first password. */
const pwProve = ref(false)
const hasPassword = computed(() => !!account.account?.password)
/** Where a code is the proof, it is a recovery code: the account has no authenticator app. */
const pwRecovery = computed(() => !!account.account?.twoStep && !account.twoStepApp)
const pwReady = computed(
  () =>
    passwordStrength(pwNew.value, account.account?.email ?? '').ok &&
    (!hasPassword.value || !!pwCurrent.value),
)
const pwError = computed(() =>
  pwOpen.value &&
  (account.error === 'weak' ||
    account.error === 'current' ||
    account.error === 'tooMany' ||
    account.error === 'offline')
    ? t(`settings.account.errors.${account.error}`)
    : null,
)
function askPassword() {
  pwCurrent.value = ''
  pwNew.value = ''
  pwProve.value = false
  account.error = null
  pwOpen.value = true
}
watch(pwOpen, (open) => {
  if (!open) pwProve.value = false
})
function passwordSaved() {
  pwOpen.value = false
  pwProve.value = false
  pwSaved.value = true
  setTimeout(() => (pwSaved.value = false), 4000)
}
async function savePassword() {
  if (!pwReady.value || pwBusy.value) return
  pwBusy.value = true
  try {
    const r = await account.setPassword(
      pwNew.value,
      hasPassword.value ? pwCurrent.value : undefined,
    )
    if (r === 'proof') pwProve.value = true
    else if (r) passwordSaved()
  } finally {
    pwBusy.value = false
  }
}
/** The first password, with the proof the writer gave. */
async function givePassword(proof: ProofGiven | null) {
  await account.setFirstPassword(pwNew.value, proof ?? { passkey: true })
  passwordSaved()
}
/**
 * What setting it ran into that the password's form answers: a password Shiro Cloud finds too
 * weak, or one set on another device meanwhile (the form then asks for it as the current one).
 */
async function passwordRefused(e: unknown): Promise<ProofAnswer> {
  if (!(e instanceof CloudError)) return undefined
  if (e.status === 400 && e.code === 'weak') {
    pwProve.value = false
    account.error = 'weak'
    return { say: null }
  }
  if ((e.status === 401 && e.code === 'current') || (e.status === 409 && e.code === 'set')) {
    await account.passwordProofsChanged()
    pwProve.value = false
    pwCurrent.value = ''
    return { say: null }
  }
  return undefined
}

// Deleting the account: the writer types their email; the server signs them out everywhere and
// erases the account in 30 days unless they sign in again. Each project they own and share is
// handed to one of its co-authors or erased, as they choose here (never lose a file, G4).
const deleteOpen = ref(false)
const deleteBusy = ref(false)
const deleteError = ref<string | null>(null)
const typed = ref('')
const emailMatches = computed(
  () =>
    !!account.account && typed.value.trim().toLowerCase() === account.account.email.toLowerCase(),
)
const shared = ref<SharedOwnedProject[]>([])
const choices = ref<Record<string, string>>({})
const allChosen = computed(() => shared.value.every((p) => !!choices.value[p.id]))
// A plan Apple bills outlives the account: only the writer can stop it, so they are told first.
const shop = useAppStoreStore()
const ai = useAiStore()
const appleGoesOn = computed(() => !!shop.subscription?.renews)
async function askDelete() {
  typed.value = ''
  deleteError.value = null
  choices.value = {}
  shared.value = []
  deleteOpen.value = true
  void ai.loadBilling()
  try {
    shared.value = await account.deletionShared()
    choices.value = Object.fromEntries(shared.value.map((p) => [p.id, '']))
  } catch (e) {
    deleteError.value = t('settings.account.delete.failed', {
      error: e instanceof Error ? e.message : String(e),
    })
  }
}
const memberName = (m: SharedOwnedProject['members'][number]) => m.name || m.email
async function confirmDelete() {
  if (!emailMatches.value || !allChosen.value || deleteBusy.value) return
  deleteBusy.value = true
  deleteError.value = null
  try {
    await account.deleteAccount(typed.value.trim(), choices.value)
    deleteOpen.value = false
  } catch (e) {
    deleteError.value = t('settings.account.delete.failed', {
      error: e instanceof Error ? e.message : String(e),
    })
  } finally {
    deleteBusy.value = false
  }
}
// Outside a router (tests), the row is still drawn.
const router = useRouter()
const toNotifications = () =>
  void router?.replace({ name: 'settings', params: { section: 'notifications' } })
</script>

<template>
  <p v-if="!account.available" class="none">{{ t('settings.account.unavailable') }}</p>

  <template v-else-if="!account.account">
    <div class="join" data-testid="join">
      <SnowPond />
      <section class="frost card" aria-labelledby="join-heading">
        <p v-if="account.deleting" class="deleting" role="status" data-testid="deleting">
          {{
            t('settings.account.delete.scheduled', { date: d(new Date(account.deleting), 'day') })
          }}
        </p>
        <header class="card-head">
          <h3 id="join-heading" class="t-book-title stack" data-testid="join-heading">
            <Transition name="turn" @before-leave="quiet">
              <span :key="words.key">{{ words.title }}</span>
            </Transition>
          </h3>
          <p class="card-hint stack">
            <Transition name="turn" @before-leave="quiet">
              <span :key="words.key" class="later">{{ words.hint }}</span>
            </Transition>
          </p>
        </header>
        <div class="halves">
          <div class="door">
            <SignInPanel glass :mode="mode" @password="onPassword">
              <template #fine><SignInTerms :mode="mode" /></template>
            </SignInPanel>
          </div>
          <ul class="perks" :aria-label="t('settings.account.perksLabel')">
            <li v-for="p in PERKS" :key="p.key">
              <span class="perk-icon"
                ><component :is="p.icon" :size="16" :stroke-width="1.8"
              /></span>
              <div>
                <b>{{ t(`settings.account.perks.${p.key}`) }}</b>
                <small>{{ t(`settings.account.perks.${p.key}Hint`) }}</small>
              </div>
            </li>
          </ul>
        </div>
      </section>
      <SignInModeSwitch class="swap" :mode="mode" @toggle="toggle" />
    </div>
  </template>

  <div v-else class="join signed" data-testid="account">
    <SnowPond />
    <div class="frost sheet">
      <SettingsTitle section="profile" />
      <p class="intro">{{ t(web ? 'settings.account.introWeb' : 'settings.account.intro') }}</p>
      <div class="shiro-islands">
        <section class="shiro-island">
          <div class="row">
            <div>
              <b>{{ t('settings.account.photo.label') }}</b>
              <small>{{ t('settings.account.photo.hint') }}</small>
              <small v-if="photoError" class="photo-error" role="alert">{{
                t(`settings.account.photo.errors.${photoError}`)
              }}</small>
            </div>
            <div class="photo-pick">
              <button
                type="button"
                class="photo-face"
                :class="{ over: photoOver }"
                :aria-label="
                  t(photo.url ? 'settings.account.photo.replace' : 'settings.account.photo.choose')
                "
                :aria-busy="photo.busy"
                data-testid="account-photo"
                @click="photoInput?.click()"
                @dragover.prevent="photoOver = true"
                @dragleave="photoOver = false"
                @drop.prevent="takePhoto($event.dataTransfer?.files[0])"
              >
                <AccountFace :icon="24" />
              </button>
              <button
                type="button"
                class="action outline"
                :disabled="photo.busy"
                data-testid="account-photo-choose"
                @click="photoInput?.click()"
              >
                {{
                  t(photo.url ? 'settings.account.photo.replace' : 'settings.account.photo.choose')
                }}
              </button>
              <button
                v-if="photo.photo"
                type="button"
                class="action outline"
                :disabled="photo.busy"
                data-testid="account-photo-remove"
                @click="removePhoto"
              >
                {{ t('settings.account.photo.remove') }}
              </button>
              <input
                ref="photoInput"
                type="file"
                accept="image/*"
                hidden
                data-testid="account-photo-file"
                @change="pickPhoto"
              />
            </div>
          </div>
          <div class="row">
            <div>
              <b>{{ t('settings.account.name') }}</b>
              <small>{{ t('settings.account.nameHint') }}</small>
            </div>
            <input
              v-model="name"
              :aria-label="t('settings.account.name')"
              :placeholder="t('settings.account.namePlaceholder')"
              autocomplete="name"
              @blur="saveName"
              @keydown.enter="saveName"
            />
          </div>
          <div class="row">
            <div>
              <b>{{ t('settings.account.email') }}</b>
              <small data-testid="account-email">{{ account.account.email }}</small>
              <!-- Created with a password: the address waits for the code Shiro emailed. -->
              <small v-if="account.unconfirmed" data-testid="account-unconfirmed">{{
                t('settings.account.confirmEmail.pending')
              }}</small>
            </div>
            <button
              v-if="account.unconfirmed"
              type="button"
              class="action outline"
              data-testid="account-confirm-email"
              @click="account.confirmOpen = true"
            >
              {{ t('settings.account.confirmEmail.open') }}
            </button>
          </div>
          <div class="row">
            <div>
              <b>{{ t('settings.account.passwordTitle') }}</b>
              <small v-if="pwSaved" role="status">{{ t('settings.account.passwordSaved') }}</small>
              <small v-else>{{
                hasPassword ? t('settings.account.passwordSet') : t('settings.account.passwordNone')
              }}</small>
            </div>
            <button
              type="button"
              class="action outline"
              data-testid="account-password"
              @click="askPassword"
            >
              {{
                hasPassword
                  ? t('settings.account.changePassword')
                  : t('settings.account.setPassword')
              }}
            </button>
          </div>
          <!-- The letters and every other email or notice are on You › Notifications. -->
          <div class="row">
            <div>
              <b>{{ t('settings.account.emails') }}</b>
              <small>{{ t('settings.account.emailsHint') }}</small>
            </div>
            <button
              type="button"
              class="action"
              data-testid="profile-notifications"
              @click="toNotifications"
            >
              {{ t('settings.sections.notifications') }}
            </button>
          </div>
          <div v-if="account.offlineModeAvailable" class="row">
            <div>
              <b>{{ t('settings.account.offline') }}</b>
              <small>{{ t('settings.account.offlineHint') }}</small>
            </div>
            <button
              type="button"
              role="switch"
              class="switch"
              data-testid="offline-mode"
              :aria-checked="account.offlineMode"
              :aria-label="t('settings.account.offline')"
              @click="account.setOfflineMode(!account.offlineMode)"
            />
          </div>
        </section>
        <InboxAddress />
        <TwoStepSettings />
        <section class="shiro-island">
          <h3 class="t-section-title">{{ t('settings.account.devices') }}</h3>
          <p v-if="!account.devices.length" class="none">{{ t('settings.account.noDevices') }}</p>
          <div v-for="dv in account.devices" :key="dv.id" class="client">
            <div class="what">
              <b>{{ dv.name }}</b>
              <small>{{
                dv.current
                  ? t('settings.account.thisDevice')
                  : t('settings.account.lastSeen', { date: d(new Date(dv.lastSeen), 'short') })
              }}</small>
              <small v-if="dv.via === 'passkey'" data-testid="device-via-passkey">{{
                t('settings.account.deviceViaPasskey')
              }}</small>
            </div>
            <button
              v-if="!dv.current"
              type="button"
              class="action danger"
              @click="account.signOutDevice(dv.id)"
            >
              {{ t('settings.account.signOut') }}
            </button>
          </div>
        </section>
        <section class="shiro-island">
          <div class="row">
            <div>
              <b>{{ t('settings.account.delete.title') }}</b>
              <small>{{ t('settings.account.delete.hint') }}</small>
            </div>
            <button
              type="button"
              class="action danger"
              data-testid="delete-account"
              @click="askDelete"
            >
              {{ t('settings.account.delete.button') }}
            </button>
          </div>
        </section>
      </div>
      <ConfirmDialog
        v-model:open="pwOpen"
        :title="
          pwProve
            ? t('settings.account.passkeys.proveTitle')
            : hasPassword
              ? t('settings.account.changePassword')
              : t('settings.account.setPassword')
        "
        :message="pwProve ? t('settings.account.passwordProve') : undefined"
        :action="pwProve ? undefined : t('settings.account.savePassword')"
        :cancel="t('settings.account.cancel')"
        stay
        :busy="pwBusy || !pwReady"
        :error="pwProve ? null : pwError"
        @confirm="savePassword"
      >
        <!-- Shiro Cloud asks for a fresh proof before it sets a first password. -->
        <div v-if="pwProve" class="pw" data-testid="password-prove">
          <ProveStep
            bare
            :proven="account.proven()"
            :proofs="account.passwordProofs"
            :recovery="pwRecovery"
            test-id="password"
            :give="givePassword"
            :send="account.sendPasswordCode"
            :reload="account.passwordProofsChanged"
            :refused="passwordRefused"
          />
        </div>
        <form v-else class="pw" data-testid="password-form" @submit.prevent="savePassword">
          <!-- For password managers: the account the password belongs to. -->
          <input
            type="email"
            class="hidden"
            autocomplete="username"
            :value="account.account.email"
            tabindex="-1"
            aria-hidden="true"
            readonly
          />
          <label v-if="hasPassword" class="shiro-field">
            {{ t('settings.account.currentPassword') }}
            <SecretInput
              v-model="pwCurrent"
              class="shiro-input"
              autocomplete="current-password"
              :placeholder="t('settings.account.passwordPlaceholder')"
              data-testid="password-current"
            />
          </label>
          <label class="shiro-field">
            {{ t('settings.account.newPassword') }}
            <SecretInput
              v-model="pwNew"
              class="shiro-input"
              autocomplete="new-password"
              :placeholder="
                hasPassword
                  ? t('settings.account.resetPasswordPlaceholder')
                  : t('settings.account.newPasswordPlaceholder')
              "
              data-testid="password-new"
            />
          </label>
          <PasswordMeter :password="pwNew" :email="account.account.email" />
          <small v-if="!pwNew" class="rule">{{ t('settings.account.passwordRule') }}</small>
          <button type="submit" hidden />
        </form>
      </ConfirmDialog>
      <ConfirmDialog
        v-model:open="deleteOpen"
        :title="t('settings.account.delete.confirmTitle')"
        :message="
          t(
            appleGoesOn
              ? 'settings.account.delete.confirmMessageApple'
              : 'settings.account.delete.confirmMessage',
          )
        "
        :action="t('settings.account.delete.action')"
        :cancel="t('settings.account.delete.cancel')"
        danger
        stay
        :busy="deleteBusy || !emailMatches || !allChosen"
        :error="deleteError"
        @confirm="confirmDelete"
      >
        <div v-if="appleGoesOn" class="shared" role="note" data-testid="delete-apple">
          <b>{{ t('appStore.deletion') }}</b>
          <small v-if="!shop.inApp">{{ t('appStore.elsewhere') }}</small>
          <button
            v-if="shop.canManage"
            type="button"
            class="action"
            data-testid="delete-apple-manage"
            @click="shop.manage()"
          >
            {{ t(shop.inApp ? 'appStore.manage' : 'appStore.open') }}
          </button>
        </div>
        <div v-if="shared.length" class="shared" data-testid="delete-shared">
          <b>{{ t('settings.account.delete.shared.title') }}</b>
          <small>{{ t('settings.account.delete.shared.hint') }}</small>
          <div v-for="p in shared" :key="p.id" class="shiro-field">
            {{ p.title }}
            <ShiroSelect
              v-model="choices[p.id]"
              :aria-label="p.title"
              :data-testid="`delete-shared-${p.id}`"
            >
              <option value="" disabled>{{ t('settings.account.delete.shared.choose') }}</option>
              <option v-for="m in p.members" :key="m.id" :value="m.id">
                {{ t('settings.account.delete.shared.handTo', { name: memberName(m) }) }}
              </option>
              <option value="erase">{{ t('settings.account.delete.shared.erase') }}</option>
            </ShiroSelect>
            <small v-if="choices[p.id] === 'erase'" class="consequence">
              {{ t('settings.account.delete.shared.eraseHint') }}
            </small>
            <small v-else-if="choices[p.id]" class="consequence">
              {{ t('settings.account.delete.shared.handHint') }}
            </small>
          </div>
        </div>
        <label class="shiro-field">
          {{ t('settings.account.delete.typeEmail', { email: account.account.email }) }}
          <input
            v-model="typed"
            class="shiro-input"
            type="email"
            autocomplete="off"
            spellcheck="false"
            data-testid="delete-email"
            @keydown.enter="confirmDelete"
          />
        </label>
      </ConfirmDialog>

      <div class="buttons">
        <button
          type="button"
          class="action outline"
          data-testid="sign-out"
          @click="account.signOut()"
        >
          {{ t('settings.account.signOut') }}
        </button>
      </div>
      <div v-if="account.error === 'waiting'" class="row warn" role="alert">
        <div>
          <b>{{ t('settings.account.errors.waiting') }}</b>
          <small>{{ t('settings.account.waitingSignOut') }}</small>
        </div>
        <button type="button" class="action danger" @click="account.signOut(true)">
          {{ t('settings.account.signOutAnyway') }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pw {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-bottom: 12px;
}
.pw .hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.pw .rule {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.shared {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}
.shared .consequence {
  color: var(--ink-muted);
}
.intro,
.none {
  max-width: 64ch;
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.none {
  margin: 0;
  font: var(--type-ui-body);
}
.deleting {
  margin: 0 0 var(--space-4);
  text-align: center;
  font: var(--type-ui-body);
  color: var(--ink);
}
.what b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
}
.row small,
.what small,
.token small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
code,
pre {
  font: 12px/1.5 var(--font-mono);
  color: var(--ink);
}
.client {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  color: var(--ink-muted);
}
.what {
  flex: 1;
  min-width: 0;
}
.inline {
  display: flex;
  gap: 8px;
  align-items: center;
}
.add {
  padding-top: 4px;
}
input[type='number'] {
  width: 96px;
}
.token {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.token b {
  font: var(--type-ui-body-strong);
}
.snippet {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 8px;
  align-items: start;
}
.snippet span {
  grid-column: 1 / -1;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.snippet pre {
  margin: 0;
  padding: 8px 10px;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.cli {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.action.primary {
  background: var(--ink);
  color: var(--on-ink);
}
.action.outline {
  border: 0;
  background: var(--sheet-sunken);
}
/* Signed out: the sign-in page's snowy pond and one pane of glass on it: "Create your account"
   across the top, the ways in on the left and what an account gives on the right, a floating
   hairline between them. The halves stack, the ways in first, when the pane is narrow. */
.join {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  align-content: start;
  flex: 1 0 auto;
  min-height: 100%;
  /* The pane keeps to the middle 860px of a wide window; the pond takes the rest. */
  padding: 72px max(clamp(24px, 3 * var(--vw), 40px), (100% - 860px) / 2) 40px;
  box-sizing: border-box;
  background: var(--desk);
}
.frost {
  position: relative;
  min-width: 0;
  box-sizing: border-box;
  border-radius: var(--radius-sheet);
  background: color-mix(in srgb, var(--sheet) 84%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
  backdrop-filter: blur(18px) saturate(1.1);
  box-shadow: var(--shadow-panel);
}
.card {
  container-type: inline-size;
  padding: 36px 0 0;
}
.card .deleting {
  padding: 0 32px;
}
.card-head {
  padding: 0 32px 28px;
  text-align: center;
}
.card-head h3 {
  margin: 0;
  text-wrap: balance;
}
.card-hint {
  margin: 6px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  text-wrap: balance;
}
.halves {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}
.door {
  min-width: 0;
  padding: 0 36px 32px;
}
.door :deep(.panel) {
  align-items: stretch;
}
.perks {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-4);
  min-width: 0;
  margin: 0;
  padding: 0 36px 32px;
  list-style: none;
}
/* The floating hairline between the halves: it starts under the heading and stops short of the
   pane's bottom edge. */
.perks::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 32px;
  left: 0;
  width: 1px;
  background: var(--line-strong);
}
.perks li {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
}
.perk-icon {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet-sunken) 80%, transparent);
  color: var(--ink);
}
.perks b {
  display: block;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.perks small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
/* The switch between creating an account and signing in, centred under the glass. */
.join .swap {
  justify-self: center;
  margin-top: var(--space-5);
}
/* The words of both modes share one place while they cross, so nothing below them moves. */
.stack {
  display: grid;
}
.stack > * {
  grid-area: 1 / 1;
}
/* Turning between the modes: the old words lift away into the frost, the new ones settle out of
   it, the hint a beat after the title. */
.turn-enter-active {
  transition:
    opacity var(--dur-drawer) var(--ease),
    transform var(--dur-drawer) var(--ease),
    filter var(--dur-drawer) var(--ease);
  transition-delay: 60ms;
}
.turn-enter-active.later {
  transition-delay: 100ms;
}
.turn-leave-active {
  transition:
    opacity var(--dur-slide) var(--ease),
    transform var(--dur-slide) var(--ease),
    filter var(--dur-slide) var(--ease);
}
.turn-enter-from {
  opacity: 0;
  transform: translateY(0.35em);
  filter: blur(4px);
}
.turn-leave-to {
  opacity: 0;
  transform: translateY(-0.35em);
  filter: blur(4px);
}
@media (prefers-reduced-motion: reduce) {
  .turn-enter-active,
  .turn-enter-active.later {
    transition-delay: 0s;
  }
  .turn-enter-from,
  .turn-leave-to {
    transform: none;
    filter: none;
  }
}
/* A narrow pane: the halves stack, the ways in first, and the hairline lies flat between them. */
@container (max-width: 599px) {
  .halves {
    grid-template-columns: minmax(0, 1fr);
  }
  .card-head {
    padding: 0 16px 20px;
  }
  .card .deleting {
    padding: 0 16px;
  }
  .door {
    padding: 0 16px 24px;
  }
  .perks {
    padding: 24px 16px;
  }
  .perks::before {
    top: 0;
    bottom: auto;
    left: 16px;
    right: 16px;
    width: auto;
    height: 1px;
  }
}
/* Phones: the pond runs to the screen's edges, the glass takes the width. */
@media (max-width: 699px) {
  .join {
    margin: 0 calc(-1 * var(--space-4)) calc(-1 * var(--space-4));
    padding: var(--space-4);
  }
  .card {
    padding-top: 28px;
  }
}
/* Signed in: the same pond, with the account on one sheet of glass a little thicker than the
   sign-in pane's, so the fields and the small print read as they do on paper. */
.signed {
  padding-top: 56px;
  padding-bottom: 56px;
}
.sheet {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 36px 40px 32px;
  background: color-mix(in srgb, var(--sheet) 92%, transparent);
}
.sheet h2 {
  margin: 0;
}
.sheet .shiro-island {
  background: color-mix(in srgb, var(--sheet-sunken) 88%, transparent);
}
.sheet .buttons {
  padding-top: 0;
}
@media (max-width: 699px) {
  .signed {
    padding: var(--space-4);
  }
  .sheet {
    padding: 28px 16px 20px;
  }
}
.buttons {
  display: flex;
  gap: 8px;
  padding-top: 8px;
}
.photo-pick {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.photo-face {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-right: var(--space-1);
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body-strong);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.photo-face:hover,
.photo-face.over {
  box-shadow: 0 0 0 3px var(--focus);
}
.photo-face[aria-busy='true'] {
  opacity: 0.6;
}
.photo-error {
  color: var(--danger) !important;
}
.row input {
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
}
</style>
