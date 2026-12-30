<script setup lang="ts">
import { CloudError } from '@shiro/core'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useDecksStore } from '../../stores/decks'
import { useUiStore } from '../../stores/ui'

// One field for any code: a gift card's (SHRO-XXXX-XXXX-XXXX) or a deck's (XXXX-XXXX-XXXX, printed
// in its box). Deck codes never hold an O, so SHRO at the start is always a gift. Opened from the
// account menu's "Redeem a code", and by the link in a gift email (`?redeem=`) with the code in.
// A gift puts the plan on the account and says so; a deck goes to its page on the shelf.
const { t } = useI18n()
const ui = useUiStore()
const backend = useBackend()
const account = useAccountStore()
const ai = useAiStore()
const decks = useDecksStore()
const router = useRouter()

const open = computed({
  get: () => !!ui.redeem,
  set: (v) => {
    if (!v) ui.redeem = null
  },
})
const code = ref(ui.redeem?.code ?? '')
const busy = ref(false)
const error = ref('')
const done = ref(false)
watch(
  () => ui.redeem,
  (r) => {
    if (!r) return
    code.value = r.code
    error.value = ''
    done.value = false
  },
)

/** The letters of a code, without its dashes and spaces. */
const plain = computed(() => code.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
const kind = computed<'gift' | 'deck'>(() => (plain.value.startsWith('SHRO') ? 'gift' : 'deck'))
const ready = computed(() => plain.value.length >= 12 && !busy.value)

async function use() {
  if (!ready.value) return
  busy.value = true
  error.value = ''
  try {
    if (kind.value === 'gift') {
      try {
        await backend.cloud?.api.redeemGift(code.value.trim())
        await backend.cloud?.refresh()
        await ai.loadBilling()
        done.value = true
        code.value = ''
      } catch (e) {
        const c = e instanceof CloudError ? e.code : 'error'
        error.value = t(
          `settings.gift.redeemErrors.${['code', 'has_plan', 'rate'].includes(c) ? c : 'error'}`,
        )
      }
      return
    }
    const r = await decks.redeem(code.value.trim())
    if ('error' in r) {
      const e = r.error === 'not_live' ? 'notLive' : r.error === 'too_many' ? 'tooMany' : r.error
      error.value = t(`decks.redeem.errors.${e}`)
      return
    }
    ui.redeem = null
    void router.push({ name: 'deck', params: { deckId: r.deck.id } })
  } finally {
    busy.value = false
  }
}

function toPlan() {
  ui.redeem = null
  void router.push({ name: 'settings', params: { section: 'plan' } })
}
function toSignIn() {
  ui.redeem = null
  void router.push({ name: 'settings', params: { section: 'profile' } })
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog redeem" data-testid="redeem-dialog">
        <DialogTitle class="shiro-dialog-title">{{ t('redeemCode.title') }}</DialogTitle>
        <DialogDescription v-if="backend.store" class="msg" data-testid="redeem-store">
          {{ t(backend.appStore ? 'appStore.codes' : 'settings.plan.store') }}
        </DialogDescription>
        <template v-else-if="!account.account">
          <DialogDescription class="msg">{{ t('redeemCode.signIn') }}</DialogDescription>
          <div class="shiro-dialog-actions">
            <button type="button" class="shiro-button primary" @click="toSignIn">
              {{ t('settings.plan.signIn') }}
            </button>
          </div>
        </template>
        <template v-else-if="done">
          <DialogDescription class="msg" role="status" data-testid="redeem-gift-done">
            {{ t('settings.gift.redeemed') }}
          </DialogDescription>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('redeemCode.close')
            }}</DialogClose>
            <button type="button" class="shiro-button primary" @click="toPlan">
              {{ t('redeemCode.seePlan') }}
            </button>
          </div>
        </template>
        <form v-else class="form" @submit.prevent="use">
          <label class="shiro-field">
            {{ t('redeemCode.label') }}
            <input
              v-model="code"
              class="shiro-input code"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              :placeholder="t('redeemCode.placeholder')"
              :aria-invalid="!!error"
              data-testid="redeem-code"
            />
          </label>
          <small v-if="error" class="error" role="alert" data-testid="redeem-error">{{
            error
          }}</small>
          <small v-else class="hint">{{ t('redeemCode.hint') }}</small>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('redeemCode.close')
            }}</DialogClose>
            <button
              type="submit"
              class="shiro-button primary"
              :disabled="!ready"
              data-testid="redeem-use"
            >
              {{ busy ? t('redeemCode.busy') : t('redeemCode.use') }}
            </button>
          </div>
        </form>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.msg {
  margin: 0 0 var(--space-4);
  color: var(--ink-muted);
}
.form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.code {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
.hint {
  color: var(--ink-faint);
}
.error {
  color: var(--danger);
}
.form .shiro-dialog-actions {
  margin-top: var(--space-3);
}
</style>
