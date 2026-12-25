<script setup lang="ts">
import { formatMoney, type Currency, type Purchase } from '@shiro/core'
import { ExternalLink } from 'lucide-vue-next'
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'

// Settings › Plan and usage, at the bottom: every payment and refund on the account, newest
// first, each with Stripe's receipt (payment experience, question 8: the receipts stay Stripe's).
// Nothing shows until there is something to show.
const { t, te, d, locale } = useI18n()
const backend = useBackend()
const rows = ref<Purchase[]>([])
const busy = ref('')

onMounted(async () => {
  rows.value = (await backend.cloud?.api.purchases().catch(() => null))?.purchases ?? []
})

const kind = (k: string) =>
  te(`pay.purchases.kind.${k}`) ? t(`pay.purchases.kind.${k}`) : t('pay.purchases.kind.payment')
const money = (p: Purchase) =>
  formatMoney(p.amount, p.currency.toLowerCase() as Currency, locale.value)

async function receipt(p: Purchase) {
  busy.value = p.id
  try {
    const r = await backend.cloud?.api.receipt(p.id)
    if (!r) return
    if (backend.openExternal) backend.openExternal(r.url)
    else window.open(r.url, '_blank', 'noopener')
  } catch {
    // No receipt after all: the button stays, nothing opens.
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <section v-if="rows.length" class="payments" data-testid="plan-payments">
    <span class="kicker">{{ t('pay.purchases.title') }}</span>
    <div v-for="p in rows.slice(0, 12)" :key="p.id" class="row">
      <span class="when">{{
        d(new Date(p.at), { year: 'numeric', month: 'short', day: 'numeric' })
      }}</span>
      <span class="what">{{ kind(p.kind) }}</span>
      <span class="amount num" :class="{ back: p.amount < 0 }">{{ money(p) }}</span>
      <button
        v-if="p.receipt"
        type="button"
        class="link"
        :disabled="busy === p.id"
        @click="receipt(p)"
      >
        {{ t('pay.purchases.receipt') }}
        <ExternalLink :size="13" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <span v-else />
    </div>
  </section>
</template>

<style scoped>
.payments {
  display: grid;
  gap: 2px;
  margin-top: var(--space-6, 24px);
}
.kicker {
  margin-bottom: 6px;
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.row {
  display: grid;
  grid-template-columns: 120px 1fr auto 92px;
  align-items: center;
  gap: 12px;
  min-height: 36px;
  border-bottom: 1px solid var(--edge);
  font: var(--type-ui-body);
}
.when {
  color: var(--ink-muted);
}
.amount {
  font-variant-numeric: tabular-nums;
}
.amount.back {
  color: var(--ink-muted);
}
.link {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 4px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
@media (max-width: 520px) {
  .row {
    grid-template-columns: 1fr auto;
  }
  .when {
    grid-column: 1 / -1;
    padding-top: 6px;
  }
}
</style>
