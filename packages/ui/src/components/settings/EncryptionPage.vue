<script setup lang="ts">
import { passphraseStrength, readRecoveryCode } from '@shiro/core'
import { Check, Copy } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { passphraseProblem } from '../../cloud/e2e-keys'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { usePlatform } from '../../platform'
import { useAccountStore } from '../../stores/account'
import { encryptionProblem, useEncryptionStore } from '../../stores/encryption'
import { useWorkspaceStore } from '../../stores/workspace'
import SecretInput from '../SecretInput.vue'
import PasswordMeter from './PasswordMeter.vue'

// Settings › Encryption (docs/sync/e2e.md, Writer experience): this device (unlocked or not, Lock
// now), the passphrase and the recovery code, and the writer's encrypted books, each with its
// switch for Shiro's hosted AI. Before encryption is set up, the one button that sets it up.
const { t } = useI18n()
const router = useRouter()
const platform = usePlatform()
const account = useAccountStore()
const workspace = useWorkspaceStore()
const encryption = useEncryptionStore()
const relative = useRelativeTime()

const email = computed(() => account.account?.email ?? '')
onMounted(() => {
  void encryption.check(true)
  if (!workspace.loaded) void workspace.refresh()
})

// ---------------------------------------------------------------- this device

const locking = ref(false)
/** Lock now found changes Shiro Cloud does not have yet: the writer may lock all the same. */
const waiting = ref(false)
async function lock(force = false) {
  if (locking.value) return
  locking.value = true
  try {
    waiting.value = (await encryption.lock(force)) === 'waiting'
  } finally {
    locking.value = false
  }
}
async function unlock() {
  waiting.value = false
  await encryption.ask('unlock')
}

// ---------------------------------------------------------------- passphrase and recovery code

type Form = null | 'passphrase' | 'code' | 'keys'
const form = ref<Form>(null)
const busy = ref(false)
const error = ref('')
const said = ref('')
/** One of the current secrets, where this device needs it typed (a browser). */
const current = ref('')
const byCode = ref(false)
const next = ref('')
const again = ref('')
const newCode = ref('')
const copied = ref(false)
/** Replacing the keys: what stores them once the writer kept the new code, and its last four. */
let finishKeys: (() => Promise<void>) | null = null
const lastFour = ref('')

function open(f: Form) {
  form.value = f
  busy.value = false
  error.value = ''
  said.value = ''
  current.value = ''
  byCode.value = false
  next.value = ''
  again.value = ''
  newCode.value = ''
  copied.value = false
  finishKeys = null
  lastFour.value = ''
}
const needsCurrent = computed(() => {
  void encryption.unlocked
  return encryption.needsCurrent()
})
const currentOk = computed(
  () =>
    !needsCurrent.value ||
    (byCode.value ? !!readRecoveryCode(current.value) : current.value.length > 0),
)
const secret = () =>
  needsCurrent.value
    ? byCode.value
      ? { code: current.value }
      : { passphrase: current.value }
    : undefined
const nextProblem = computed(() => {
  if (!next.value) return null
  // The meter says that one is among the first anyone tries; the rest is said here.
  if (passphraseStrength(next.value, email.value).problem === 'common') return null
  return passphraseProblem(next.value, email.value)
})
const mismatch = computed(() => !!again.value && next.value !== again.value)
const canChange = computed(
  () =>
    currentOk.value &&
    !!next.value &&
    !passphraseProblem(next.value, email.value) &&
    next.value === again.value,
)

function why(e: unknown) {
  const p = encryptionProblem(e)
  if (p.kind === 'wrong')
    return t(
      p.what === 'code' ? 'encryption.unlock.wrongCode' : 'encryption.unlock.wrongPassphrase',
    )
  if (p.kind === 'wait')
    return t('encryption.unlock.wait', { when: relative(new Date(p.until).toISOString()) })
  if (p.kind === 'offline') return t('encryption.unlock.offline')
  return t('encryption.unlock.failed', { error: p.message })
}

async function changePassphrase() {
  if (!canChange.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await encryption.changePassphrase(next.value, secret())
    open(null)
    said.value = t('encryption.settings.changed')
  } catch (e) {
    error.value = why(e)
  } finally {
    busy.value = false
  }
}
async function makeCode() {
  if (!currentOk.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    newCode.value = await encryption.newRecoveryCode(secret())
  } catch (e) {
    error.value = why(e)
  } finally {
    busy.value = false
  }
}
/** Replacing the keys, first step: the new passphrase; the new code is made here, not stored yet. */
async function startKeys() {
  if (!canChange.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const r = await encryption.replaceKeys(next.value, secret())
    finishKeys = r.finish
    newCode.value = r.code
  } catch (e) {
    error.value = why(e)
  } finally {
    busy.value = false
  }
}
const keptCode = computed(
  () =>
    !!newCode.value &&
    lastFour.value.trim().toUpperCase() === newCode.value.replace(/-/g, '').slice(-4),
)
/** Second step: the writer has the code; everything is stored at once. */
async function finishKeysNow() {
  if (!keptCode.value || !finishKeys || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await finishKeys()
    open(null)
    said.value = t('encryption.settings.keysReplaced')
  } catch (e) {
    error.value = why(e)
  } finally {
    busy.value = false
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(newCode.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // No clipboard here: the code is on screen to write down.
  }
}

// ---------------------------------------------------------------- the encrypted books

const books = computed(() => workspace.projects.filter((p) => p.e2e))
/** Shiro's hosted AI in each book, once its book was read; missing while it is not known. */
const ai = ref<Record<string, boolean>>({})
const toggling = ref<string | null>(null)
watch(
  [books, () => encryption.unlocked] as const,
  async ([list, unlocked]) => {
    if (!unlocked) return void (ai.value = {})
    for (const b of list) {
      if (b.id in ai.value) continue
      const on = await encryption.bookAi(b.id).catch(() => null)
      if (on !== null) ai.value = { ...ai.value, [b.id]: on }
    }
  },
  { immediate: true },
)
async function toggleAi(id: string) {
  if (toggling.value || !(id in ai.value)) return
  toggling.value = id
  try {
    const on = !ai.value[id]
    if (await encryption.setBookAi(id, on)) ai.value = { ...ai.value, [id]: on }
  } catch {
    // The book could not be opened now: the switch stays as it was.
  } finally {
    toggling.value = null
  }
}
</script>

<template>
  <p class="intro">{{ t('encryption.settings.intro') }}</p>

  <p v-if="!account.account" class="intro">
    {{ t('encryption.settings.signedOut') }}
    <button
      type="button"
      class="link"
      @click="router.replace({ name: 'settings', params: { section: 'profile' } })"
    >
      {{ t('settings.plan.signIn') }}
    </button>
  </p>

  <div v-else class="shiro-islands">
    <section v-if="encryption.isSetUp === false" class="shiro-island">
      <div class="row" data-testid="encryption-start">
        <div>
          <b>{{ t('encryption.settings.startTitle') }}</b>
          <small>{{ t('encryption.settings.startHint') }}</small>
        </div>
        <button type="button" class="action" @click="encryption.ask('setup')">
          {{ t('encryption.settings.start') }}
        </button>
      </div>
    </section>

    <template v-else-if="encryption.isSetUp">
      <section class="shiro-island">
        <div class="row" data-testid="encryption-device">
          <div>
            <b>{{ t('encryption.settings.device') }}</b>
            <small>{{
              encryption.unlocked
                ? t('encryption.settings.unlocked')
                : t('encryption.settings.lockedHint')
            }}</small>
          </div>
          <button
            v-if="encryption.unlocked"
            type="button"
            class="action"
            data-testid="encryption-lock"
            :disabled="locking"
            @click="lock()"
          >
            {{ locking ? t('encryption.settings.locking') : t('encryption.settings.lock') }}
          </button>
          <button
            v-else
            type="button"
            class="action"
            data-testid="encryption-unlock-here"
            @click="unlock"
          >
            {{ t('encryption.settings.unlock') }}
          </button>
        </div>
        <div v-if="waiting && encryption.unlocked" class="row" role="alert">
          <div>
            <small>{{ t('encryption.settings.waiting') }}</small>
          </div>
          <button type="button" class="action" :disabled="locking" @click="lock(true)">
            {{ t('encryption.settings.lockAnyway') }}
          </button>
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('encryption.settings.secrets') }}</h3>
        <div class="row">
          <div>
            <b>{{ t('encryption.settings.passphrase') }}</b>
            <small>{{ t('encryption.settings.passphraseHint') }}</small>
            <small v-if="said" class="said" role="status">{{ said }}</small>
          </div>
          <button
            v-if="form !== 'passphrase'"
            type="button"
            class="action"
            data-testid="encryption-change"
            :disabled="!encryption.unlocked"
            @click="open('passphrase')"
          >
            {{ t('encryption.settings.change') }}
          </button>
        </div>
        <form
          v-if="form === 'passphrase'"
          class="form"
          novalidate
          @submit.prevent="changePassphrase"
        >
          <label v-if="needsCurrent" class="shiro-field">
            {{ byCode ? t('encryption.settings.currentCode') : t('encryption.settings.current') }}
            <SecretInput
              v-model="current"
              passphrase
              :code="byCode"
              class="shiro-input"
              :autocomplete="byCode ? 'off' : 'current-password'"
              spellcheck="false"
              data-testid="encryption-current"
            />
            <button type="button" class="link" @click="((byCode = !byCode), (current = ''))">
              {{ byCode ? t('encryption.unlock.usePassphrase') : t('encryption.unlock.useCode') }}
            </button>
          </label>
          <label class="shiro-field">
            {{ t('encryption.settings.newPassphrase') }}
            <SecretInput
              v-model="next"
              passphrase
              class="shiro-input"
              autocomplete="new-password"
              data-testid="encryption-next"
            />
            <PasswordMeter :password="next" :email="email" passphrase />
            <small v-if="nextProblem" class="bad" role="status">{{
              t(`encryption.setup.problems.${nextProblem}`)
            }}</small>
          </label>
          <label class="shiro-field">
            {{ t('encryption.setup.again') }}
            <SecretInput
              v-model="again"
              passphrase
              class="shiro-input"
              autocomplete="new-password"
              data-testid="encryption-next-again"
            />
            <small v-if="mismatch" class="bad" role="status">{{
              t('encryption.setup.problems.mismatch')
            }}</small>
          </label>
          <p v-if="error" class="bad" role="alert">{{ error }}</p>
          <div class="buttons">
            <button type="button" class="action" :disabled="busy" @click="open(null)">
              {{ t('scene.cancel') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!canChange || busy"
              data-testid="encryption-save"
            >
              {{ busy ? t('encryption.settings.saving') : t('encryption.settings.save') }}
            </button>
          </div>
        </form>

        <div class="row">
          <div>
            <b>{{ t('encryption.settings.code') }}</b>
            <small>{{ t('encryption.settings.codeHint') }}</small>
          </div>
          <button
            v-if="form !== 'code'"
            type="button"
            class="action"
            data-testid="encryption-new-code"
            :disabled="!encryption.unlocked"
            @click="open('code')"
          >
            {{ t('encryption.settings.newCode') }}
          </button>
        </div>
        <form v-if="form === 'code' && !newCode" class="form" novalidate @submit.prevent="makeCode">
          <label v-if="needsCurrent" class="shiro-field">
            {{ byCode ? t('encryption.settings.currentCode') : t('encryption.settings.current') }}
            <SecretInput
              v-model="current"
              passphrase
              :code="byCode"
              class="shiro-input"
              :autocomplete="byCode ? 'off' : 'current-password'"
              spellcheck="false"
            />
            <button type="button" class="link" @click="((byCode = !byCode), (current = ''))">
              {{ byCode ? t('encryption.unlock.usePassphrase') : t('encryption.unlock.useCode') }}
            </button>
          </label>
          <p v-if="error" class="bad" role="alert">{{ error }}</p>
          <div class="buttons">
            <button type="button" class="action" :disabled="busy" @click="open(null)">
              {{ t('scene.cancel') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!currentOk || busy"
              data-testid="encryption-make-code"
            >
              {{ busy ? t('encryption.settings.making') : t('encryption.settings.makeCode') }}
            </button>
          </div>
        </form>
        <div v-if="form === 'code' && newCode" class="form" data-testid="encryption-new-code-shown">
          <b>{{ t('encryption.settings.newCodeTitle') }}</b>
          <small>{{ t('encryption.settings.newCodeHint') }}</small>
          <output class="code">{{ newCode }}</output>
          <div class="buttons">
            <button type="button" class="action" @click="copy">
              <component :is="copied ? Check : Copy" :size="14" aria-hidden="true" />
              {{ copied ? t('encryption.setup.copied') : t('encryption.setup.copy') }}
            </button>
            <button type="button" class="shiro-button primary" @click="open(null)">
              {{ t('encryption.settings.done') }}
            </button>
          </div>
        </div>

        <div class="row">
          <div>
            <b>{{ t('encryption.settings.keys') }}</b>
            <small>{{ t('encryption.settings.keysHint') }}</small>
          </div>
          <button
            v-if="form !== 'keys'"
            type="button"
            class="action"
            data-testid="encryption-replace-keys"
            :disabled="!encryption.unlocked"
            @click="open('keys')"
          >
            {{ t('encryption.settings.replaceKeys') }}
          </button>
        </div>
        <form
          v-if="form === 'keys' && !newCode"
          class="form"
          novalidate
          @submit.prevent="startKeys"
        >
          <small>{{ t('encryption.settings.keysWhat') }}</small>
          <label v-if="needsCurrent" class="shiro-field">
            {{ byCode ? t('encryption.settings.currentCode') : t('encryption.settings.current') }}
            <input
              v-model="current"
              class="shiro-input"
              :class="{ mono: byCode }"
              :type="byCode ? 'text' : 'password'"
              :autocomplete="byCode ? 'off' : 'current-password'"
              spellcheck="false"
            />
            <button type="button" class="link" @click="((byCode = !byCode), (current = ''))">
              {{ byCode ? t('encryption.unlock.usePassphrase') : t('encryption.unlock.useCode') }}
            </button>
          </label>
          <label class="shiro-field">
            {{ t('encryption.settings.newPassphrase') }}
            <input
              v-model="next"
              class="shiro-input"
              type="password"
              autocomplete="new-password"
              data-testid="encryption-keys-next"
            />
            <PasswordMeter :password="next" :email="email" passphrase />
            <small v-if="nextProblem" class="bad" role="status">{{
              t(`encryption.setup.problems.${nextProblem}`)
            }}</small>
          </label>
          <label class="shiro-field">
            {{ t('encryption.setup.again') }}
            <input
              v-model="again"
              class="shiro-input"
              type="password"
              autocomplete="new-password"
              data-testid="encryption-keys-again"
            />
            <small v-if="mismatch" class="bad" role="status">{{
              t('encryption.setup.problems.mismatch')
            }}</small>
          </label>
          <p v-if="error" class="bad" role="alert">{{ error }}</p>
          <div class="buttons">
            <button type="button" class="action" :disabled="busy" @click="open(null)">
              {{ t('scene.cancel') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!canChange || busy"
              data-testid="encryption-keys-continue"
            >
              {{ t('encryption.setup.continue') }}
            </button>
          </div>
        </form>
        <form
          v-if="form === 'keys' && newCode"
          class="form"
          novalidate
          data-testid="encryption-keys-code"
          @submit.prevent="finishKeysNow"
        >
          <b>{{ t('encryption.setup.codeTitle') }}</b>
          <small>{{ t('encryption.setup.codeHint') }}</small>
          <output class="code">{{ newCode }}</output>
          <div class="buttons">
            <button type="button" class="action" @click="copy">
              <component :is="copied ? Check : Copy" :size="14" aria-hidden="true" />
              {{ copied ? t('encryption.setup.copied') : t('encryption.setup.copy') }}
            </button>
          </div>
          <label class="shiro-field">
            {{ t('encryption.setup.last') }}
            <input
              v-model="lastFour"
              class="shiro-input mono"
              maxlength="4"
              autocomplete="off"
              spellcheck="false"
              data-testid="encryption-keys-last"
            />
          </label>
          <p v-if="error" class="bad" role="alert">{{ error }}</p>
          <div class="buttons">
            <button type="button" class="action" :disabled="busy" @click="open(null)">
              {{ t('scene.cancel') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!keptCode || busy"
              data-testid="encryption-keys-finish"
            >
              {{ busy ? t('encryption.settings.replacing') : t('encryption.settings.replaceNow') }}
            </button>
          </div>
        </form>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('encryption.settings.books') }}</h3>
        <p v-if="!books.length" class="none">{{ t('encryption.settings.noBooks') }}</p>
        <p v-else-if="!encryption.unlocked" class="none">
          {{ t('encryption.settings.booksLocked') }}
        </p>
        <template v-else>
          <div v-for="b in books" :key="b.id" class="row" data-testid="encryption-book">
            <div>
              <b>{{ b.title }}</b>
              <small>{{ t('encryption.settings.hostedAi') }}</small>
            </div>
            <button
              type="button"
              role="switch"
              class="switch"
              :aria-checked="!!ai[b.id]"
              :aria-label="t('encryption.settings.hostedAiFor', { title: b.title })"
              :disabled="!(b.id in ai) || toggling === b.id"
              @click="toggleAi(b.id)"
            />
          </div>
        </template>
      </section>
    </template>
  </div>

  <p v-if="account.account" class="foot">
    {{ t('encryption.settings.lost') }}
    <template v-if="platform.kind === 'web'"> {{ t('encryption.settings.browser') }}</template>
  </p>
</template>

<style scoped>
.intro,
.none,
.foot {
  margin: -12px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.intro + .intro {
  margin-top: 8px;
}
.none {
  margin: 0;
}
.foot {
  margin: 0;
  font: var(--type-ui-meta);
}
.said {
  color: var(--ink);
}
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-width: 420px;
  padding: var(--space-2) 0 var(--space-4);
}
.form small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.buttons {
  display: flex;
  gap: var(--space-2);
  justify-content: flex-end;
}
.code {
  display: block;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--paper);
  font: 600 15px/1.4 var(--font-mono);
  letter-spacing: 0.04em;
  text-align: center;
  user-select: all;
  overflow-wrap: anywhere;
}
.bad,
.form small.bad {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.link {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
</style>
