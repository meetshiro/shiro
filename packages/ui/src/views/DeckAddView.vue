<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { useBackend } from '../backend/types'
import BrandArt from '../components/base/BrandArt.vue'
import DeckRedeem from '../components/decks/DeckRedeem.vue'
import { useDecksStore } from '../stores/decks'

// Where the link printed in a deck's box lands (`#/decks/add?code=…`, docs/decks.md): the code
// typed in already, one button to add the deck to the writer's shelf. Phone store builds unlock
// nothing, so there the page only says so.
const { t } = useI18n()
const route = useRoute()
const decks = useDecksStore()
const store = !!useBackend().store
const code = computed(() => (typeof route.query.code === 'string' ? route.query.code : ''))
/** Back here after signing in, with the code still typed in. */
const back = computed(() => route.fullPath)
</script>

<template>
  <div class="deck-add" data-testid="deck-add-view">
    <RouterLink :to="{ name: 'home' }" class="home">
      <ArrowLeft :size="16" aria-hidden="true" />
      {{ t('decks.home') }}
    </RouterLink>
    <div class="card">
      <BrandArt name="enso-draw" class="enso" />
      <h1>{{ t('decks.add.title') }}</h1>
      <p v-if="store" data-testid="deck-add-store">
        {{ t(decks.appStore ? 'appStore.codes' : 'decks.add.store') }}
      </p>
      <template v-else>
        <p>{{ t('decks.add.body') }}</p>
        <DeckRedeem :initial="code" />
      </template>
      <RouterLink
        v-if="!decks.signedIn && !store"
        :to="{ name: 'sign-in', query: { next: back } }"
        class="sign-in"
      >
        {{ t('decks.add.signIn') }}
      </RouterLink>
    </div>
  </div>
</template>

<style scoped>
.deck-add {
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
.sign-in {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
</style>
