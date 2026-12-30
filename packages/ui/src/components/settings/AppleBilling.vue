<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStoreStore } from '../../stores/appStore'

// On the plan tile (Settings › Plan and billing), in every app, when Apple bills the account: that
// it does, what the plan becomes at its renewal, and the way to change or cancel it, which only
// the writer has. A subscription that waits behind another plan is said too: it is paid twice.
const { t, d } = useI18n()
const shop = useAppStoreStore()

const sub = computed(() => shop.subscription)
const waits = computed(() => sub.value?.role === 'waiting')
const name = (plan: string) => t(`settings.plan.plans.${plan}`)
/** A lower plan or another length, from the renewal on. */
const next = computed(() => {
  const s = sub.value
  if (!shop.byApple || !s?.next || !s.periodEnd) return ''
  return t(`appStore.next.${s.next.interval}`, {
    plan: name(s.next.plan),
    date: d(new Date(s.periodEnd), { year: 'numeric', month: 'long', day: 'numeric' }),
  })
})
</script>

<template>
  <div v-if="shop.byApple || waits" class="apple" data-testid="plan-apple">
    <template v-if="shop.byApple">
      <small>{{ t('appStore.billedBy') }}</small>
      <small v-if="next" data-testid="plan-apple-next">{{ next }}</small>
      <small v-if="!shop.inApp">{{ t('appStore.elsewhere') }}</small>
    </template>
    <p v-if="waits" role="status" data-testid="plan-apple-waiting">
      {{ t('appStore.waiting', { plan: name(sub!.plan) }) }}
    </p>
    <button
      v-if="shop.canManage"
      type="button"
      class="shiro-button small"
      :disabled="!!shop.busy"
      data-testid="plan-apple-manage"
      @click="shop.manage()"
    >
      {{ t(shop.inApp ? 'appStore.manage' : 'appStore.open') }}
    </button>
  </div>
</template>

<style scoped>
.apple {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
small,
p {
  margin: 0;
  max-width: 56ch;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-wrap: pretty;
}
p {
  color: var(--ink);
}
.shiro-button {
  margin-top: 4px;
  background: var(--sheet-sunken);
}
</style>
