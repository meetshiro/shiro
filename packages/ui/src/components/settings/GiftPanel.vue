<script setup lang="ts">
import { langOf } from '@shiro/core'
import {
  CloudError,
  GIFT_MONTHS,
  GIFT_PLANS,
  GIFT_PRICES,
  formatMoney,
  type Currency,
  type Gift,
  type GiftMonths,
  type GiftPlan,
} from '@shiro/core'
import { Gift as GiftIcon } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useCheckoutStore } from '../../stores/checkout'
import ShiroSelect from '../base/ShiroSelect.vue'

// Settings › Gifts: give Shiro Cloud Plus or Max for six or twelve months, and the gifts already
// given with their codes and printable cards. Paying opens Stripe in the browser, like a plan. A
// gift's code is used in the code dialog (RedeemDialog), from the account menu or the email.
const props = defineProps<{ currency: Currency }>()
const { t, d, locale } = useI18n()
const backend = useBackend()
const account = useAccountStore()
const api = () => backend.cloud?.api
const pay = useCheckoutStore()

const money = (minor: number) => formatMoney(minor, props.currency, locale.value)
const open = (url: string) =>
  backend.openExternal ? backend.openExternal(url) : window.open(url, '_blank', 'noopener')

// Giving.
const giving = ref(false)
const plan = ref<GiftPlan>('cloud')
const months = ref<GiftMonths>(12)
const toName = ref('')
const toEmail = ref('')
const sendOn = ref('')
const from = ref(account.account?.name ?? '')
watch(
  () => account.account?.name,
  (n) => {
    if (n && !from.value) from.value = n
  },
)
const message = ref('')
const lang = ref<'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'>(langOf(locale.value))
const price = computed(() => money(GIFT_PRICES[plan.value][months.value][props.currency]))
const today = new Date().toISOString().slice(0, 10)
const busy = ref(false)
const failed = ref('')
async function give() {
  if (!toName.value.trim() || !from.value.trim()) return
  // In a browser, the tab is taken during the click: after the request it would be blocked.
  const at = pay.reserve()
  busy.value = true
  failed.value = ''
  try {
    const r = await api()?.buyGift({
      plan: plan.value,
      months: months.value,
      currency: props.currency,
      to: {
        name: toName.value.trim(),
        ...(toEmail.value.trim() ? { email: toEmail.value.trim() } : {}),
      },
      from: from.value.trim(),
      message: message.value.trim(),
      ...(sendOn.value ? { sendAt: new Date(`${sendOn.value}T08:00:00`).toISOString() } : {}),
      lang: lang.value,
    })
    if (r) {
      const before = new Set(gifts.value.filter((g) => g.status !== 'pending').map((g) => g.id))
      const name = t('pay.what.gift', { plan: t(`settings.plan.plans.${plan.value}`) })
      pay.start(
        {
          kind: 'gift',
          name,
          url: r.url,
          check: async () => {
            await load()
            const g = gifts.value.find((x) => x.status !== 'pending' && !before.has(x.id))
            if (!g) return null
            return {
              kind: 'gift',
              name,
              action: g.card ? { label: t('pay.gift.act'), run: () => open(g.card!) } : undefined,
            }
          },
        },
        at,
      )
    } else at.drop()
  } catch (e) {
    at.drop()
    failed.value = t(
      `settings.gift.errors.${e instanceof CloudError && e.code === 'limit' ? 'limit' : 'error'}`,
    )
  } finally {
    busy.value = false
  }
}

// The gifts given, refreshed when the writer comes back from paying.
const gifts = ref<Gift[]>([])
async function load() {
  gifts.value =
    (
      await api()
        ?.gifts()
        .catch(() => null)
    )?.gifts ?? gifts.value
}
onMounted(() => {
  void load()
  window.addEventListener('focus', load)
})
onBeforeUnmount(() => window.removeEventListener('focus', load))
watch(
  () => account.account?.id,
  () => void load(),
)
const when = (iso: string) => d(new Date(iso), { year: 'numeric', month: 'long', day: 'numeric' })
</script>

<template>
  <section class="gifts" data-testid="gifts">
    <div class="give-head">
      <span class="icon"><GiftIcon :size="16" :stroke-width="1.8" /></span>
      <div>
        <b>{{ t('settings.gift.title') }}</b>
        <small>{{ t('settings.gift.pitch') }}</small>
      </div>
      <button
        v-if="!giving"
        type="button"
        class="shiro-button"
        data-testid="gift-start"
        @click="giving = true"
      >
        {{ t('settings.gift.start') }}
      </button>
    </div>

    <form v-if="giving" class="give shiro-island" data-testid="gift-form" @submit.prevent="give">
      <div class="choice">
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.gift.plan')">
          <button
            v-for="p in GIFT_PLANS"
            :key="p"
            type="button"
            role="radio"
            :aria-checked="plan === p"
            :class="{ on: plan === p }"
            :data-testid="`gift-plan-${p}`"
            @click="plan = p"
          >
            {{ t(`settings.plan.plans.${p}`) }}
          </button>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.gift.length')">
          <button
            v-for="m in GIFT_MONTHS"
            :key="m"
            type="button"
            role="radio"
            :aria-checked="months === m"
            :class="{ on: months === m }"
            :data-testid="`gift-months-${m}`"
            @click="months = m"
          >
            {{ t('settings.gift.months', { n: m }) }}
          </button>
        </div>
        <b class="price" data-testid="gift-price">{{ price }}</b>
      </div>
      <small>{{ t(`settings.gift.planNote.${plan}`) }}</small>

      <div class="grid">
        <label class="shiro-field">
          {{ t('settings.gift.toName') }}
          <input
            v-model="toName"
            class="shiro-input"
            required
            maxlength="60"
            data-testid="gift-to"
          />
        </label>
        <label class="shiro-field">
          {{ t('settings.gift.from') }}
          <input v-model="from" class="shiro-input" required maxlength="60" />
        </label>
        <label class="shiro-field">
          {{ t('settings.gift.toEmail') }}
          <input v-model="toEmail" class="shiro-input" type="email" maxlength="200" />
          <small>{{ t('settings.gift.toEmailHint') }}</small>
        </label>
        <label class="shiro-field">
          {{ t('settings.gift.sendOn') }}
          <input
            v-model="sendOn"
            class="shiro-input"
            type="date"
            :min="today"
            :disabled="!toEmail"
          />
          <small>{{ t('settings.gift.sendOnHint') }}</small>
        </label>
      </div>
      <label class="shiro-field">
        {{ t('settings.gift.message') }}
        <textarea v-model="message" class="shiro-input" maxlength="300" rows="3" />
      </label>
      <div class="foot">
        <ShiroSelect v-model="lang" :aria-label="t('settings.gift.lang')">
          <option value="en">{{ t('settings.gift.langs.en') }}</option>
          <option value="fr">{{ t('settings.gift.langs.fr') }}</option>
          <option value="de">{{ t('settings.gift.langs.de') }}</option>
          <option value="es">{{ t('settings.gift.langs.es') }}</option>
          <option value="hi">{{ t('settings.gift.langs.hi') }}</option>
          <option value="ja">{{ t('settings.gift.langs.ja') }}</option>
        </ShiroSelect>
        <span class="spacer" />
        <button type="button" class="shiro-button" @click="giving = false">
          {{ t('settings.gift.cancel') }}
        </button>
        <button
          type="submit"
          class="shiro-button primary"
          :disabled="busy || !toName.trim() || !from.trim()"
          data-testid="gift-buy"
        >
          {{ t('settings.gift.buy', { price }) }}
        </button>
      </div>
      <small class="fine">{{ t('settings.gift.fine') }}</small>
      <small v-if="failed" class="error" role="alert">{{ failed }}</small>
    </form>

    <ul v-if="gifts.length" class="given" data-testid="gifts-given">
      <li v-for="g in gifts" :key="g.id">
        <div>
          <b>{{
            t('settings.gift.given', {
              plan: t(`settings.plan.plans.${g.plan}`),
              months: t('settings.gift.months', { n: g.months }),
              name: g.to.name,
            })
          }}</b>
          <small>
            {{ t(`settings.gift.status.${g.status}`, { date: g.sendAt ? when(g.sendAt) : '' }) }}
            <span v-if="g.code" class="mono">{{ g.code }}</span>
          </small>
        </div>
        <button v-if="g.card" type="button" class="shiro-button small" @click="open(g.card)">
          {{ t('settings.gift.card') }}
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.gifts {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
b {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.error {
  color: var(--danger, var(--vermilion-text));
}
.give-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.give-head > div {
  flex: 1;
  min-width: 0;
}
.icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
.give {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
}
.choice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
.price {
  margin-inline-start: auto;
  font: var(--type-ui-heading);
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3) var(--space-4);
}
@media (max-width: 560px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
.shiro-field {
  margin-bottom: 0;
}
.foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.spacer {
  flex: 1;
}
.fine {
  color: var(--ink-faint);
}
.given {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}
.given li {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--line);
}
.given li > div {
  flex: 1;
  min-width: 0;
}
.mono {
  margin-inline-start: var(--space-2);
  font: var(--type-mono-count);
  color: var(--ink);
  user-select: all;
}
</style>
