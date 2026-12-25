<script setup lang="ts">
import { currencyFor, type Currency } from '@shiro/core'
import { Ticket } from 'lucide-vue-next'
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useUiStore } from '../../stores/ui'
import GiftPanel from './GiftPanel.vue'

// Settings › Gifts: giving Shiro Cloud and the gifts already given (GiftPanel), on a page of its own
// rather than under the plans. A gift card received is used in the code dialog, opened from here
// too. Prices are in the account's currency once it paid anything, else the system region's guess.
const { t, locale } = useI18n()
const account = useAccountStore()
const ai = useAiStore()
const ui = useUiStore()

const currency = computed<Currency>(
  () =>
    ai.billing?.currency ??
    currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
)
onMounted(() => {
  if (account.account && !ai.billing) void ai.loadBilling()
})
</script>

<template>
  <div class="gifts-page" data-testid="gifts-page">
    <GiftPanel :currency="currency" />
    <p class="have">
      <Ticket :size="16" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('redeemCode.giftLine') }}</span>
      <button
        type="button"
        class="link"
        data-testid="gifts-redeem"
        @click="ui.redeem = { code: '' }"
      >
        {{ t('redeemCode.menu') }}
      </button>
    </p>
  </div>
</template>

<style scoped>
.gifts-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  max-width: 760px;
}
.have {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.link {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
</style>
