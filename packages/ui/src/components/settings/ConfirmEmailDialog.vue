<script setup lang="ts">
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import ConfirmEmail from './ConfirmEmail.vue'

// The code that confirms the address, in a dialog: opened by the button beside the address in
// Profile, and by itself when Shiro Cloud refuses something that waits for the address to be
// confirmed (sharing, publishing, a plan, hosted AI, an agent): it then says so. The same boxes
// as on the card in the corner (ConfirmEmailCard), which Settings covers and Later puts away.
// The code sends itself at its sixth digit, so there is nothing to press but Close; the dialog
// closes by itself once the address is confirmed, here or on another device.
// A letter mistyped at sign-up is put right here too: the address is changed while it is not
// confirmed, and the code goes to the new one.
// After two weeks without confirming, the dialog opens by itself each time Shiro opens and
// cannot be put away by a key or a click beside it: confirming comes first. One way past it is
// left, named for what it is for: getting to the books to export them.
// And when someone else proved the address meanwhile (they signed in by email or with Google,
// and have an account of their own on it), the dialog says so and asks which address this
// account is to have: its own, or that same one if it was the writer all along.
const { t } = useI18n()
const account = useAccountStore()

/** The form that names another address: open from the start when this one was taken. */
const changing = ref(false)
const address = ref('')
const busy = ref(false)
watch(
  () => account.confirmOpen && account.addressTaken,
  (taken) => {
    if (taken) changing.value = true
  },
  { immediate: true },
)
/** Past two weeks: only confirming, or asking to export first, closes it. */
const held = (e: Event) => {
  if (account.mustConfirm) e.preventDefault()
}
function exportFirst() {
  account.confirmSkipped = true
  account.confirmOpen = false
}
/** The address was the writer's all along: the code goes there, and typing it joins the two. */
async function same() {
  if (busy.value) return
  busy.value = true
  try {
    if (await account.sendEmailCode()) changing.value = false
  } finally {
    busy.value = false
  }
}
watch(
  () => account.unconfirmed,
  (waiting) => {
    if (!waiting) account.confirmOpen = false
  },
)
watch(
  () => account.confirmOpen,
  (open) => {
    if (open) return
    changing.value = false
    address.value = ''
  },
)
async function change() {
  const to = address.value.trim()
  if (busy.value || !to.includes('@')) return
  busy.value = true
  try {
    if (!(await account.changeEmail(to))) return
    changing.value = false
    address.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <DialogRoot v-model:open="account.confirmOpen">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent
        class="shiro-dialog"
        data-testid="confirm-email-dialog"
        @escape-key-down="held"
        @pointer-down-outside="held"
        @interact-outside="held"
      >
        <DialogTitle class="shiro-dialog-title">{{
          t('settings.account.confirmEmail.title')
        }}</DialogTitle>
        <p v-if="account.mustConfirm" class="needed" data-testid="confirm-email-must">
          {{ t('settings.account.confirmEmail.must') }}
        </p>
        <p v-else-if="account.confirmNeeded" class="needed" data-testid="confirm-email-needed">
          {{ t('settings.account.confirmEmail.needed') }}
        </p>
        <template v-if="account.addressTaken">
          <DialogDescription class="msg" data-testid="confirm-email-taken">{{
            t('settings.account.confirmEmail.taken', { email: account.account?.email })
          }}</DialogDescription>
          <button
            type="button"
            class="shiro-button"
            :disabled="busy"
            data-testid="confirm-email-same"
            @click="same"
          >
            {{ t('settings.account.confirmEmail.sendTo', { email: account.account?.email }) }}
          </button>
          <p v-if="account.confirmError" class="err" role="alert">
            {{ t(`settings.account.confirmEmail.${account.confirmError}`) }}
          </p>
        </template>
        <template v-else>
          <DialogDescription class="msg">{{
            t('settings.account.confirmEmail.body', { email: account.account?.email })
          }}</DialogDescription>
          <ConfirmEmail roomy />
        </template>
        <form
          v-if="changing"
          class="change"
          data-testid="confirm-email-change-form"
          @submit.prevent="change"
        >
          <label class="shiro-field">
            {{ t('settings.account.confirmEmail.newAddress') }}
            <input
              v-model="address"
              class="shiro-input"
              type="email"
              autocomplete="email"
              required
              data-testid="confirm-email-address"
            />
          </label>
          <button
            type="submit"
            class="shiro-button"
            :disabled="busy || !address.includes('@')"
            data-testid="confirm-email-change-go"
          >
            {{ t('settings.account.confirmEmail.change') }}
          </button>
        </form>
        <div class="shiro-dialog-actions">
          <button
            v-if="!changing"
            type="button"
            class="wrong"
            data-testid="confirm-email-change"
            @click="changing = true"
          >
            {{ t('settings.account.confirmEmail.wrong') }}
          </button>
          <span class="gap" />
          <button
            v-if="account.mustConfirm"
            type="button"
            class="shiro-button"
            data-testid="confirm-email-export-first"
            @click="exportFirst"
          >
            {{ t('settings.account.confirmEmail.exportFirst') }}
          </button>
          <DialogClose v-else class="shiro-button" type="button">{{
            t('settings.account.confirmEmail.close')
          }}</DialogClose>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.msg,
.needed {
  margin: 0 0 16px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
  overflow-wrap: anywhere;
}
.needed {
  margin-bottom: 6px;
  color: var(--ink);
}
.err {
  margin: var(--space-2) 0 0;
  font: var(--type-ui-meta);
  color: var(--danger);
}
.change {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-top: var(--space-4);
}
.change .shiro-field {
  align-self: stretch;
  margin-bottom: var(--space-2);
}
.shiro-dialog-actions {
  align-items: center;
}
.gap {
  flex: 1;
}
.wrong {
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
.wrong:hover {
  color: var(--ink);
  text-decoration-color: currentColor;
}
.wrong:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
