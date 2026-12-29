<script setup lang="ts">
import { currencyFor, formatMoney, type Currency, type DeckOffer } from '@shiro/core'
import { ArrowLeft } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useBackend } from '../backend/types'
import BrandArt from '../components/base/BrandArt.vue'
import { useAiStore } from '../stores/ai'
import { useDecksStore } from '../stores/decks'

// Where a deck's sale page sends its buyers (`#/decks/<id>/buy`, docs/decks.md, "Buying a
// deck"): the deck, its price, one button to Stripe. A free account is all it takes, so a guest
// is sent to sign in or make one and comes back here. Phone store builds sell no deck; the iPhone
// and iPad app opens none that was bought either, so there the page asks for no offer and says so.
const props = defineProps<{ deckId: string }>()
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const decks = useDecksStore()
const store = !!useBackend().store

const offer = ref<DeckOffer | null | 'offline' | undefined>(undefined)
onMounted(async () => {
  if (decks.appStore) return
  offer.value = await decks.offer(props.deckId)
})
const sold = computed(() => (offer.value && offer.value !== 'offline' ? offer.value : null))
const pack = computed(() => decks.pack(props.deckId))
const held = computed(() => !!pack.value)
const title = computed(() => {
  if (decks.appStore) return pack.value ? decks.edition(pack.value).title : t('decks.shelf.title')
  const o = sold.value
  if (!o) return t('decks.buy.loading')
  const l = locale.value as keyof DeckOffer['titles']
  return o.titles[l] ?? o.titles.en ?? Object.values(o.titles)[0] ?? props.deckId
})
/** What the writer pays in: the currency of their first payment, else their language's. */
const currency = computed<Currency>(
  () =>
    useAiStore().billing?.currency ??
    currencyFor(typeof navigator === 'undefined' ? locale.value : navigator.language),
)
const price = computed(() =>
  sold.value ? formatMoney(sold.value.prices[currency.value], currency.value, locale.value) : '',
)
/** Back here after signing in. */
const back = computed(() => route.fullPath)

const buying = ref<'idle' | 'busy' | 'failed'>('idle')
async function buy() {
  if (!sold.value) return
  buying.value = 'busy'
  const r = await decks.buy(props.deckId, title.value, currency.value, {
    label: t('pay.deck.act'),
    run: () => router.push({ name: 'deck', params: { deckId: props.deckId } }),
  })
  buying.value = r === 'failed' ? 'failed' : 'idle'
}
</script>

<template>
  <div class="deck-buy" data-testid="deck-buy-view">
    <RouterLink :to="{ name: 'home' }" class="home">
      <ArrowLeft :size="16" aria-hidden="true" />
      {{ t('decks.home') }}
    </RouterLink>
    <div class="card">
      <BrandArt name="enso-draw" class="enso" />
      <h1>{{ title }}</h1>
      <p v-if="offer === null" data-testid="deck-buy-none">{{ t('decks.buy.notForSale') }}</p>
      <p v-else-if="offer === 'offline'" role="alert">{{ t('decks.buy.offline') }}</p>
      <p v-else-if="decks.appStore && !held" data-testid="deck-buy-closed">
        {{ t('appStore.deck') }}
      </p>
      <template v-else-if="sold || decks.appStore">
        <template v-if="held">
          <p data-testid="deck-buy-held">{{ t('decks.buy.held') }}</p>
          <RouterLink
            :to="{ name: 'deck', params: { deckId } }"
            class="shiro-button primary"
            data-testid="deck-buy-open"
          >
            {{ t('decks.buy.open') }}
          </RouterLink>
        </template>
        <template v-else>
          <p>{{ t('decks.buy.body') }}</p>
          <p v-if="store" data-testid="deck-buy-store">{{ t('decks.buy.store') }}</p>
          <template v-else-if="decks.signedIn">
            <button
              type="button"
              class="shiro-button primary"
              :disabled="buying === 'busy'"
              data-testid="deck-buy"
              @click="buy"
            >
              {{ t('decks.buy.buy', { price }) }}
            </button>
            <p class="quiet">{{ t('decks.buy.refund') }}</p>
            <p v-if="buying === 'failed'" class="quiet" role="alert">
              {{ t('decks.buy.failed') }}
            </p>
          </template>
          <template v-else>
            <p>{{ t('decks.buy.account') }}</p>
            <RouterLink
              :to="{ name: 'sign-in', query: { next: back } }"
              class="shiro-button primary"
              data-testid="deck-buy-sign-in"
            >
              {{ t('decks.buy.signIn') }}
            </RouterLink>
          </template>
        </template>
      </template>
    </div>
  </div>
</template>

<style scoped>
.deck-buy {
  min-height: calc(100 * var(--vh));
  display: grid;
  grid-template-rows: auto 1fr;
  background: var(--desk);
  color: var(--ink);
  padding: 18px max(16px, env(safe-area-inset-right, 0px)) 40px
    max(16px, env(safe-area-inset-left, 0px));
}
.home {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-muted);
  text-decoration: none;
  font: var(--type-ui-meta);
  padding: 6px 10px 6px 6px;
  border-radius: var(--radius-md);
}
.home:hover {
  background: var(--rail);
}
.card {
  align-self: center;
  justify-self: center;
  width: min(460px, 100%);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-6);
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.enso {
  width: 44px;
  height: 44px;
}
h1 {
  margin: 0;
  font: var(--type-page-title);
}
p {
  margin: 0;
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.quiet {
  font: var(--type-ui-meta);
}
.shiro-button {
  align-self: flex-start;
  text-decoration: none;
}
</style>
