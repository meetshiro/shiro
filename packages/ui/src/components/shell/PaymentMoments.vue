<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'
import { useAiStore } from '../../stores/ai'
import { useAppStoreStore } from '../../stores/appStore'
import { useNoticesStore } from '../../stores/notices'
import { whenIdle } from '../../composables/whenIdle'
import CheckoutSheet from './CheckoutSheet.vue'
import PaidMoment from './PaidMoment.vue'

// Everything about paying that is not on the Plan page (payment experience): the waiting sheet
// while Stripe's page is open, the thank you once the payment is in, and, when a renewal was
// declined, a card in the corner painted with rain, at most once a day, until the card works. A
// plan Apple bills has its payment put right with Apple, in the iOS app too. Mounted for as long as
// the app runs, so what the App Store sends at any time is heard from the start (stores/appStore).
const { t, d } = useI18n()
const account = useAccountStore()
const ai = useAiStore()
const notices = useNoticesStore()
const route = useRoute()
const router = useRouter()
const backend = useBackend()

const SEEN = 'shiro.pay.declined'
const today = () => new Date().toISOString().slice(0, 10)
function seenToday() {
  try {
    return globalThis.localStorage?.getItem(SEEN) === today()
  } catch {
    return false
  }
}
function markSeen() {
  try {
    globalThis.localStorage?.setItem(SEEN, today())
  } catch {
    // Private mode: the card may come back tomorrow all the same.
  }
}

const shop = useAppStoreStore()
/** A phone app from a store says nothing of a card Stripe holds, nor of one it cannot lead to. */
const quiet = computed(() => !!backend.store && !(shop.byApple && shop.inApp))
const paid = computed(() => !!account.account && account.account.plan !== 'free')
// A paid account's billing is read once the app is idle, so a declined card is known.
watch(
  paid,
  (p) => {
    if (p && !ai.billing) whenIdle(() => void ai.loadBilling().catch(() => {}))
  },
  { immediate: true },
)

function toPlan(query: Record<string, string> = {}) {
  const inBook = typeof route.params.projectId === 'string'
  void router.push({
    name: inBook ? 'lens-settings' : 'settings',
    params: { ...(inBook ? route.params : {}), section: 'plan' },
    query,
  })
}

watch(
  () => (ai.billing?.status === 'past_due' ? ai.billing.graceUntil : null),
  (until) => {
    if (!until || quiet.value || seenToday() || route.name === 'sign-in') return
    markSeen()
    const apple = shop.byApple
    const words = apple ? 'appStore.declined' : 'pay.declined'
    const plan = t(`settings.plan.plans.${account.account?.plan ?? 'cloud'}`)
    notices.say({
      key: 'pay-declined',
      look: 'tip',
      level: 'needed',
      sticky: true,
      colour: 'vermilion',
      text: t(`${words}.title`),
      eyebrow: t('pay.declined.place'),
      action: apple
        ? {
            label: t(shop.inApp ? 'appStore.manage' : 'appStore.open'),
            run: () => void shop.manage(),
          }
        : { label: t('pay.declined.act'), run: () => toPlan({ fix: 'card' }) },
      tip: {
        scene: 'rain',
        place: t('pay.declined.place'),
        body: [
          [
            {
              text: t(`${words}.body`, {
                plan,
                date: d(new Date(until), { month: 'long', day: 'numeric' }),
              }),
            },
          ],
          [{ text: t(`${words}.after`) }],
        ],
        off: { label: t('pay.declined.later'), run: () => {} },
      },
    })
  },
  { immediate: true },
)
</script>

<template>
  <CheckoutSheet />
  <PaidMoment />
</template>
