<script setup lang="ts">
import { passphraseStrength, readRecoveryCode } from '@shiro/core'
import { Check, Copy, Download, Lock, Printer } from 'lucide-vue-next'
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, nextTick, ref, watch } from 'vue'
import { useDialogSteps } from '../../stepMotion'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { passphraseProblem, type E2ESetup } from '../../cloud/e2e-keys'
import { download } from '../../compile'
import { saveEverything } from '../../composables/saving'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useAccountStore } from '../../stores/account'
import { encryptionProblem, useEncryptionStore } from '../../stores/encryption'
import { useNoticesStore } from '../../stores/notices'
import { useWorkspaceStore } from '../../stores/workspace'
import PasswordMeter from '../settings/PasswordMeter.vue'
import SecretInput from '../SecretInput.vue'

// The dialogs of end-to-end encrypted books (docs/sync/e2e.md, Writer experience), one at a time,
// opened by the encryption store: setting encryption up the first time (what it means, the
// passphrase, the recovery code, then typing it back), unlocking a device, "What changes?", allowing Shiro's hosted AI
// in a book, and the first share of readable chapters from one. Each resolves the store's `ask`.
// It also says the two things an encrypted book's device has to tell the writer: a restore point
// kept before a large removal, and changes from Shiro Cloud that this device could not open.
const { t } = useI18n()
const backend = useBackend()
const account = useAccountStore()
const encryption = useEncryptionStore()
const relative = useRelativeTime()

const open = computed({
  get: () => encryption.dialog !== null,
  set: (o) => {
    if (!o) encryption.close(false)
  },
})
// What the dialog shows stays while it fades out.
const kind = ref(encryption.dialog)
watch(
  () => encryption.dialog,
  (d) => {
    if (!d) return
    kind.value = d
    reset()
    void nextTick(() => first.value?.focus())
  },
)

/** The share dialog's words: a template for My library says so. */
const shareWords = computed(() =>
  encryption.shareFor === 'library' ? 'encryption.shareLibrary' : 'encryption.share',
)

const email = computed(() => account.account?.email ?? '')
const first = ref<{ focus: () => void } | null>(null)
const busy = ref(false)
const error = ref('')

// ---------------------------------------------------------------- setting up

const step = ref<1 | 2 | 3 | 4>(1)
const passphrase = ref('')
const again = ref('')
const setup = ref<E2ESetup | null>(null)
const typedBack = ref('')
const copied = ref(false)

/**
 * Each step slides in from the side it is on, the dialog easing to its height, and "Step 2" rolls
 * up into "Step 3" (stepMotion.ts).
 */
const setupBody = ref<HTMLElement>()
const setupKicker = ref<HTMLElement>()
useDialogSteps(setupBody, () => step.value, {
  order: (s) => s,
  roll: () => setupKicker.value,
})

function reset() {
  step.value = 1
  passphrase.value = ''
  again.value = ''
  setup.value = null
  typedBack.value = ''
  copied.value = false
  busy.value = false
  error.value = ''
  typed.value = ''
  byCode.value = false
}

/** What keeps the passphrase from being taken, said under the fields; null when it is good. */
const passProblem = computed(() => {
  if (!passphrase.value) return null
  // The meter says that one is among the first anyone tries; the rest is said here.
  if (passphraseStrength(passphrase.value, email.value).problem === 'common') return null
  return passphraseProblem(passphrase.value, email.value)
})
const passOk = computed(
  () => !passphraseProblem(passphrase.value, email.value) && passphrase.value === again.value,
)
const mismatch = computed(() => !!again.value && passphrase.value !== again.value)

async function toCode() {
  if (!passOk.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    setup.value = await encryption.begin(passphrase.value)
    step.value = 3
  } catch (e) {
    error.value = said(e, 'encryption.setup.failed')
  } finally {
    busy.value = false
  }
}

const code = computed(() => setup.value?.code ?? '')
// The code is typed back on a step of its own, with the code no longer on screen: that is what
// shows a copy was kept, and that it is whole.
const typedCode = computed(() => readRecoveryCode(typedBack.value))
const codeOk = computed(() => !!code.value && typedCode.value === code.value)
const codeWrong = computed(() => !!typedCode.value && typedCode.value !== code.value)
function toCheck() {
  step.value = 4
  error.value = ''
  void nextTick(() => first.value?.focus())
}

async function copy() {
  try {
    await navigator.clipboard.writeText(code.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    // No clipboard here: the code is on screen to write down.
  }
}
const sheet = () =>
  [
    t('encryption.setup.printTitle'),
    '',
    code.value,
    '',
    t('encryption.setup.printFor', { email: email.value }),
    t('encryption.setup.printKeep'),
  ].join('\n')

async function save() {
  const data = new TextEncoder().encode(`${sheet()}\n`)
  const name = t('encryption.setup.fileName')
  if (backend.saveFile) await backend.saveFile(name, data)
  else download(name, data, 'text/plain')
}
/** Prints the code alone on a page, from a frame of its own: never the app around it. */
function print() {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'
  document.body.append(frame)
  const doc = frame.contentDocument
  if (!doc) return frame.remove()
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  doc.open()
  doc.write(
    `<!doctype html><title>${esc(t('encryption.setup.printTitle'))}</title>` +
      `<body style="font:16px/1.5 Georgia,serif;margin:3cm">` +
      `<h1 style="font-size:20px">${esc(t('encryption.setup.printTitle'))}</h1>` +
      `<p style="font:24px/1.4 ui-monospace,Menlo,monospace;letter-spacing:1px">${esc(code.value)}</p>` +
      `<p>${esc(t('encryption.setup.printFor', { email: email.value }))}</p>` +
      `<p>${esc(t('encryption.setup.printKeep'))}</p></body>`,
  )
  doc.close()
  frame.contentWindow?.focus()
  frame.contentWindow?.print()
  setTimeout(() => frame.remove(), 60_000)
}

async function finish() {
  if (!codeOk.value || busy.value || !setup.value) return
  busy.value = true
  error.value = ''
  try {
    await setup.value.finish()
    encryption.close(true)
  } catch (e) {
    error.value = said(e, 'encryption.setup.failed')
  } finally {
    busy.value = false
  }
}

// ---------------------------------------------------------------- unlocking

const typed = ref('')
const byCode = ref(false)
const canUnlock = computed(() =>
  byCode.value ? !!readRecoveryCode(typed.value) : typed.value.length > 0,
)

function said(e: unknown, failed: string) {
  const p = encryptionProblem(e)
  if (p.kind === 'wrong')
    return t(
      p.what === 'code' ? 'encryption.unlock.wrongCode' : 'encryption.unlock.wrongPassphrase',
    )
  if (p.kind === 'wait')
    return t('encryption.unlock.wait', { when: relative(new Date(p.until).toISOString()) })
  if (p.kind === 'offline') return t('encryption.unlock.offline')
  return t(failed, { error: p.message })
}

async function unlock() {
  if (!canUnlock.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await encryption.unlock(byCode.value ? { code: typed.value } : { passphrase: typed.value })
    encryption.close(true)
  } catch (e) {
    error.value = said(e, 'encryption.unlock.failed')
  } finally {
    busy.value = false
  }
}
function swap() {
  byCode.value = !byCode.value
  typed.value = ''
  error.value = ''
  void nextTick(() => first.value?.focus())
}

const LINES = ['sealed', 'off', 'ai', 'lost'] as const

// ---------------------------------------------------------------- notices

const cloud = backend.cloud ?? null
const notices = useNoticesStore()
const workspace = useWorkspaceStore()
// A large part of the book was just removed here. The removal is not held back, since it may be
// meant; the restore point kept just before is one click away.
watch(
  () => cloud?.state.dropped?.at,
  (at) => {
    const d = cloud?.state.dropped
    if (!at || !d) return
    notices.say({
      text: t('encryption.notices.dropped'),
      colour: 'ochre',
      key: 'e2e-dropped',
      sticky: true,
      action: {
        label: t('encryption.notices.bringBack'),
        run: () => void bringBack(d.id, d.checkpoint),
      },
    })
  },
)
async function bringBack(id: string, checkpoint: string) {
  try {
    await saveEverything()
    await cloud?.e2eRestore(id, checkpoint)
    workspace.touch()
    notices.say({ text: t('encryption.notices.broughtBack'), colour: 'moss', ms: 12000 })
  } catch {
    notices.say({ text: t('encryption.notices.notBroughtBack'), colour: 'vermilion', ms: 12000 })
  }
}
// A change came that this device's key does not open. Nothing of the device's copy was
// replaced, and it is not counted as holding that change; starting the app again asks Shiro
// Cloud for it afresh.
watch(
  () => cloud?.state.unreadable?.at,
  (at) => {
    if (!at) return
    notices.say({
      text: t('encryption.notices.unreadable'),
      colour: 'vermilion',
      key: 'e2e-unreadable',
      sticky: true,
      action: {
        label: t('encryption.notices.retry'),
        run: () => void saveEverything().then(() => window.location.reload()),
      },
    })
  },
)
// A book this device knows as encrypted is no longer one on Shiro Cloud. It was not opened, so
// its copy here was not sent readable; only Shiro's team can say what happened to its row.
watch(
  () => cloud?.state.downgraded?.at,
  (at) => {
    if (!at) return
    notices.say({
      text: t('encryption.notices.downgraded'),
      colour: 'vermilion',
      key: 'e2e-downgraded',
      sticky: true,
    })
  },
)
// A change another device made is missing from what Shiro Cloud sent, though a later one says it
// was stored before (EE-19). The copy here does not settle and nothing goes up from it.
watch(
  () => cloud?.state.withheld?.at,
  (at) => {
    if (!at) return
    notices.say({
      text: t('encryption.notices.withheld'),
      colour: 'vermilion',
      key: 'e2e-withheld',
      sticky: true,
      action: {
        label: t('encryption.notices.retry'),
        run: () => void saveEverything().then(() => window.location.reload()),
      },
    })
  },
)
// Shiro Cloud answered this book with another book's key and card (EE-22). It was not opened.
watch(
  () => cloud?.state.mismatched?.at,
  (at) => {
    if (!at) return
    notices.say({
      text: t('encryption.notices.mismatched'),
      colour: 'vermilion',
      key: 'e2e-mismatched',
      sticky: true,
    })
  },
)
// The keys were replaced on another device: this one forgot its key and asks again.
watch(
  () => cloud?.e2e.state.replaced,
  (now) => {
    if (!now) return
    notices.say({
      text: t('encryption.notices.replaced'),
      colour: 'ochre',
      key: 'e2e-replaced',
      sticky: true,
      action: {
        label: t('encryption.settings.unlock'),
        run: () => void encryption.ask('unlock'),
      },
    })
  },
)
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay encryption-overlay" />
      <DialogContent
        class="shiro-dialog encryption-dialog"
        :data-testid="`encryption-${kind}`"
        @interact-outside="(e) => (kind === 'setup' || busy) && e.preventDefault()"
      >
        <!-- Setting up, once per account. -->
        <template v-if="kind === 'setup'">
          <p ref="setupKicker" class="kicker">{{ t('encryption.setup.step', { n: step }) }}</p>
          <!-- The step, in one place: it slides to the next (stepMotion.ts). -->
          <div ref="setupBody" class="step-body">
            <template v-if="step === 1">
              <DialogTitle class="shiro-dialog-title">{{
                t('encryption.about.title')
              }}</DialogTitle>
              <DialogDescription as-child>
                <ul class="lines">
                  <li v-for="l in LINES" :key="l">
                    <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
                    <span>{{ t(`encryption.about.lines.${l}`) }}</span>
                  </li>
                </ul>
              </DialogDescription>
              <div class="shiro-dialog-actions">
                <button type="button" class="shiro-button" @click="encryption.close(false)">
                  {{ t('scene.cancel') }}
                </button>
                <button
                  type="button"
                  class="shiro-button primary"
                  data-testid="encryption-continue"
                  @click="
                    () => {
                      step = 2
                      nextTick(() => first?.focus())
                    }
                  "
                >
                  {{ t('encryption.setup.continue') }}
                </button>
              </div>
            </template>
            <form v-else-if="step === 2" novalidate @submit.prevent="toCode">
              <DialogTitle class="shiro-dialog-title">{{
                t('encryption.setup.passTitle')
              }}</DialogTitle>
              <DialogDescription class="shiro-dialog-text lead">{{
                t('encryption.setup.never')
              }}</DialogDescription>
              <label class="shiro-field">
                {{ t('encryption.setup.passphrase') }}
                <SecretInput
                  ref="first"
                  v-model="passphrase"
                  passphrase
                  class="shiro-input"
                  name="encryption-passphrase"
                  autocomplete="new-password"
                  data-testid="encryption-passphrase"
                />
                <PasswordMeter :password="passphrase" :email="email" passphrase />
                <small v-if="passProblem" class="bad" role="status">{{
                  t(`encryption.setup.problems.${passProblem}`)
                }}</small>
                <small v-else-if="!passphrase">{{ t('encryption.setup.rule') }}</small>
              </label>
              <label class="shiro-field">
                {{ t('encryption.setup.again') }}
                <SecretInput
                  v-model="again"
                  passphrase
                  class="shiro-input"
                  name="encryption-passphrase-again"
                  autocomplete="new-password"
                  data-testid="encryption-passphrase-again"
                />
                <small v-if="mismatch" class="bad" role="status">{{
                  t('encryption.setup.problems.mismatch')
                }}</small>
              </label>
              <p v-if="error" class="err" role="alert">{{ error }}</p>
              <div class="shiro-dialog-actions">
                <button type="button" class="shiro-button" :disabled="busy" @click="step = 1">
                  {{ t('encryption.setup.back') }}
                </button>
                <button
                  type="submit"
                  class="shiro-button primary"
                  :disabled="!passOk || busy"
                  data-testid="encryption-continue"
                >
                  {{ t('encryption.setup.continue') }}
                </button>
              </div>
            </form>
            <form v-else-if="step === 3" novalidate @submit.prevent="toCheck">
              <DialogTitle class="shiro-dialog-title">{{
                t('encryption.setup.codeTitle')
              }}</DialogTitle>
              <DialogDescription class="shiro-dialog-text lead">{{
                t('encryption.setup.codeHint')
              }}</DialogDescription>
              <output class="code" data-testid="encryption-code">{{ code }}</output>
              <div class="code-actions">
                <!-- A phone's webview cannot print: the file's share sheet does. -->
                <button
                  v-if="!backend.store"
                  type="button"
                  class="shiro-button small"
                  @click="print"
                >
                  <Printer :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                    t('encryption.setup.print')
                  }}
                </button>
                <button type="button" class="shiro-button small" @click="save">
                  <Download :size="14" :stroke-width="1.8" aria-hidden="true" />{{
                    t('encryption.setup.save')
                  }}
                </button>
                <button type="button" class="shiro-button small" @click="copy">
                  <component
                    :is="copied ? Check : Copy"
                    :size="14"
                    :stroke-width="1.8"
                    aria-hidden="true"
                  />{{ copied ? t('encryption.setup.copied') : t('encryption.setup.copy') }}
                </button>
              </div>
              <div class="shiro-dialog-actions">
                <button type="button" class="shiro-button" @click="step = 2">
                  {{ t('encryption.setup.back') }}
                </button>
                <button
                  type="submit"
                  class="shiro-button primary"
                  data-testid="encryption-continue"
                >
                  {{ t('encryption.setup.kept') }}
                </button>
              </div>
            </form>
            <form v-else novalidate @submit.prevent="finish">
              <DialogTitle class="shiro-dialog-title">{{
                t('encryption.setup.checkTitle')
              }}</DialogTitle>
              <DialogDescription class="shiro-dialog-text lead">{{
                t('encryption.setup.checkHint')
              }}</DialogDescription>
              <label class="shiro-field">
                {{ t('encryption.unlock.code') }}
                <input
                  ref="first"
                  v-model="typedBack"
                  class="shiro-input mono"
                  name="encryption-code-check"
                  autocomplete="off"
                  autocapitalize="characters"
                  spellcheck="false"
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                  :aria-invalid="codeWrong"
                  data-testid="encryption-code-check"
                />
                <small v-if="codeWrong" class="bad" role="status">{{
                  t('encryption.setup.checkWrong')
                }}</small>
              </label>
              <p class="shiro-dialog-text">{{ t('encryption.setup.promise') }}</p>
              <p v-if="error" class="err" role="alert">{{ error }}</p>
              <div class="shiro-dialog-actions">
                <button
                  type="button"
                  class="shiro-button"
                  :disabled="busy"
                  @click="((step = 3), (typedBack = ''))"
                >
                  {{ t('encryption.setup.seeAgain') }}
                </button>
                <button
                  type="submit"
                  class="shiro-button primary"
                  :disabled="!codeOk || busy"
                  data-testid="encryption-finish"
                >
                  {{ busy ? t('encryption.setup.working') : t('encryption.setup.finish') }}
                </button>
              </div>
            </form>
          </div>
        </template>

        <!-- Unlocking this device. -->
        <form v-else-if="kind === 'unlock'" novalidate @submit.prevent="unlock">
          <DialogTitle class="shiro-dialog-title">{{
            byCode ? t('encryption.unlock.codeTitle') : t('encryption.unlock.title')
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text lead">{{
            byCode ? t('encryption.unlock.codeNext') : t('encryption.unlock.hint')
          }}</DialogDescription>
          <label class="shiro-field">
            {{ byCode ? t('encryption.unlock.code') : t('encryption.unlock.passphrase') }}
            <SecretInput
              ref="first"
              :key="byCode ? 'code' : 'passphrase'"
              v-model="typed"
              passphrase
              :code="byCode"
              class="shiro-input"
              :name="byCode ? 'encryption-recovery-code' : 'encryption-passphrase'"
              :autocomplete="byCode ? 'off' : 'current-password'"
              :placeholder="
                byCode ? 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' : t('encryption.unlock.placeholder')
              "
              spellcheck="false"
              data-testid="encryption-unlock-secret"
            />
          </label>
          <p v-if="error" class="err" role="alert" data-testid="encryption-unlock-error">
            {{ error }}
          </p>
          <button type="button" class="link" @click="swap">
            {{ byCode ? t('encryption.unlock.usePassphrase') : t('encryption.unlock.useCode') }}
          </button>
          <div class="shiro-dialog-actions">
            <button
              type="button"
              class="shiro-button"
              :disabled="busy"
              @click="encryption.close(false)"
            >
              {{ t('encryption.unlock.notNow') }}
            </button>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!canUnlock || busy"
              data-testid="encryption-unlock"
            >
              {{ busy ? t('encryption.unlock.unlocking') : t('encryption.unlock.unlock') }}
            </button>
          </div>
        </form>

        <!-- "What changes?" -->
        <template v-else-if="kind === 'about'">
          <DialogTitle class="shiro-dialog-title">{{
            t('encryption.about.readTitle')
          }}</DialogTitle>
          <DialogDescription as-child>
            <ul class="lines">
              <li v-for="l in LINES" :key="l">
                <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
                <span>{{ t(`encryption.about.lines.${l}`) }}</span>
              </li>
            </ul>
          </DialogDescription>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button primary" @click="encryption.close(true)">
              {{ t('encryption.about.close') }}
            </button>
          </div>
        </template>

        <!-- An app built without encrypted books (the iPhone app). -->
        <template v-else-if="kind === 'elsewhere'">
          <DialogTitle class="shiro-dialog-title">{{
            t('encryption.elsewhere.title')
          }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">
            {{ t('encryption.elsewhere.body') }}
          </DialogDescription>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button primary" @click="encryption.close(false)">
              {{ t('encryption.about.close') }}
            </button>
          </div>
        </template>

        <!-- Shiro's hosted AI in the open encrypted book. -->
        <template v-else-if="kind === 'hostedAi'">
          <DialogTitle class="shiro-dialog-title">{{ t('encryption.hostedAi.title') }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t('encryption.hostedAi.text')
          }}</DialogDescription>
          <p class="shiro-dialog-text after">{{ t('encryption.hostedAi.later') }}</p>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="encryption.close(false)">
              {{ t('encryption.hostedAi.keep') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              data-testid="encryption-allow-ai"
              @click="encryption.close(true)"
            >
              {{ t('encryption.hostedAi.allow') }}
            </button>
          </div>
        </template>

        <!-- The first share of readable content from the open encrypted book: with readers, or
             a template for My library. -->
        <template v-else-if="kind === 'share'">
          <DialogTitle class="shiro-dialog-title">{{ t(`${shareWords}.title`) }}</DialogTitle>
          <DialogDescription class="shiro-dialog-text">{{
            t(`${shareWords}.text`)
          }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button" @click="encryption.close(false)">
              {{ t('scene.cancel') }}
            </button>
            <button
              type="button"
              class="shiro-button primary"
              data-testid="encryption-share"
              @click="encryption.close(true)"
            >
              {{ t(`${shareWords}.action`) }}
            </button>
          </div>
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
/* Above You and Settings, where Settings › Encryption opens these: this component is mounted
   before them, so at the same height their window would paint over it. */
.encryption-overlay {
  z-index: 42;
}
.shiro-dialog.encryption-dialog {
  z-index: 43;
}
.step-body {
  display: contents;
}
.kicker {
  margin: 0 0 var(--space-2);
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.lead {
  margin-bottom: var(--space-4);
}
.after {
  margin-top: var(--space-3);
}
.lines {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
  font: var(--type-ui-body);
}
.lines li {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}
.lines svg {
  flex: none;
  transform: translateY(2px);
  color: var(--ink-faint);
}
.code {
  display: block;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  background: var(--paper);
  font: 600 16px/1.4 var(--font-mono);
  letter-spacing: 0.04em;
  text-align: center;
  user-select: all;
  overflow-wrap: anywhere;
}
.code-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: var(--space-3) 0 var(--space-4);
}
.code-actions .shiro-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.mono {
  font-family: var(--font-mono);
  text-transform: uppercase;
}
.bad,
.err {
  color: var(--danger);
}
.err {
  margin: 0 0 var(--space-3);
  font: var(--type-ui-meta);
}
.link {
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
