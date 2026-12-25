<script setup lang="ts">
import { searchCards, searchRecipes, type DeckEdition } from '@shiro/core'
import { Search } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import DeckFace from './DeckFace.vue'

// What's wrong (docs/decks.md): the deck's front door. The problems a writer feels, in their own
// words; each opens a recipe. Find it narrows them, then shows the cards for the same words.

const props = defineProps<{ edition: DeckEdition }>()
const emit = defineEmits<{ recipe: [id: string]; card: [id: string] }>()
const { t } = useI18n()

const query = ref('')
const asked = computed(() => query.value.trim())
const recipes = computed(() =>
  asked.value ? searchRecipes(props.edition, asked.value) : (props.edition.recipes ?? []),
)
const cards = computed(() => (asked.value ? searchCards(props.edition, asked.value) : []))
</script>

<template>
  <section class="deck-wrong" data-testid="deck-wrong">
    <h2 class="question">{{ t('decks.wrong.question') }}</h2>
    <p class="intro">{{ t('decks.wrong.intro') }}</p>
    <label class="find">
      <Search :size="15" aria-hidden="true" />
      <input
        v-model="query"
        type="search"
        :placeholder="t('decks.wrong.find')"
        :aria-label="t('decks.wrong.find')"
        data-testid="wrong-find"
      />
    </label>
    <ul v-if="recipes.length" class="problems">
      <li v-for="r in recipes" :key="r.id">
        <button type="button" :data-recipe="r.id" @click="emit('recipe', r.id)">
          {{ r.problem }}
        </button>
      </li>
    </ul>
    <p v-else-if="!cards.length" class="quiet">
      {{ t('decks.wrong.foundNone', { query: asked }) }}
    </p>
    <template v-if="cards.length">
      <h3 class="t-section-title">{{ t('decks.wrong.cards', { query: asked }) }}</h3>
      <ul class="cards">
        <li v-for="c in cards" :key="c.id">
          <button type="button" :data-card="c.id" @click="emit('card', c.id)">
            <DeckFace :file="c.front" :alt="''" :turned="c.turned" class="thumb" />
            <span
              ><b>{{ c.id }}</b> {{ c.name }}<small>{{ c.for }}</small></span
            >
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>

<style scoped>
.deck-wrong {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-width: 640px;
}
.question {
  margin: 0;
  font: var(--type-page-title);
  color: inherit;
}
.intro,
.quiet {
  margin: 0;
  font: var(--type-ui-body);
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
}
.find {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk-ink) 9%, var(--deck-night));
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
}
.find input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: inherit;
  outline: none;
}
.problems,
.cards {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
}
.problems button {
  width: 100%;
  text-align: left;
  padding: 12px 4px;
  border: 0;
  border-bottom: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
  background: none;
  font: var(--type-ui-body-strong);
  color: inherit;
  cursor: pointer;
}
.problems button:hover,
.problems button:focus-visible {
  color: var(--deck-glow);
}
.cards {
  gap: var(--space-2);
}
.cards button {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  width: 100%;
  text-align: left;
  padding: 4px;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: inherit;
  cursor: pointer;
}
.cards .thumb {
  width: 40px;
  flex: none;
}
.cards small {
  display: block;
  font: var(--type-ui-meta);
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
}
</style>
