<script setup lang="ts">
import { recipeCards, type DeckEdition, type DeckRecipe } from '@shiro/core'
import { ArrowLeft } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DeckFace from './DeckFace.vue'
import DeckWorksheet from './DeckWorksheet.vue'

// One recipe (docs/decks.md, "What's wrong"), in one sitting: the problem and what is going on,
// then three steps down the page, nothing behind a click: read the cards, answer the questions
// about your own book, and the one change to make tonight. A logbook shows it done.

const props = defineProps<{ edition: DeckEdition; deck: string; recipe: DeckRecipe }>()
const emit = defineEmits<{ back: []; card: [id: string]; see: [id: string, rows: number[]] }>()
const { t } = useI18n()

const read = computed(() => recipeCards(props.edition, props.recipe))
const logbook = computed(() => {
  const s = props.recipe.see
  const c = s && props.edition.cards.find((x) => x.id === s.card)
  return s && c ? { card: c, rows: s.rows } : null
})
</script>

<template>
  <article class="deck-recipe" :data-recipe="recipe.id" data-testid="deck-recipe">
    <button type="button" class="back" @click="emit('back')">
      <ArrowLeft :size="15" aria-hidden="true" />
      {{ t('decks.wrong.back') }}
    </button>
    <h2 class="problem">{{ recipe.problem }}</h2>
    <p class="cause">{{ recipe.cause }}</p>

    <ol class="steps">
      <li v-if="read.length">
        <h3><span class="num">1</span> {{ t('decks.recipe.read') }}</h3>
        <ul class="read">
          <li v-for="c in read" :key="c.id">
            <button type="button" :data-card="c.id" @click="emit('card', c.id)">
              <DeckFace :file="c.front" :alt="c.name" :turned="c.turned" />
              <small
                ><b>{{ c.id }}</b> {{ c.name }}</small
              >
            </button>
          </li>
        </ul>
      </li>
      <li>
        <h3>
          <span class="num">{{ read.length ? 2 : 1 }}</span> {{ t('decks.recipe.yourBook') }}
        </h3>
        <DeckWorksheet
          :deck="deck"
          :sheet="recipe.id"
          :title="recipe.problem"
          :rows="recipe.worksheet.rows"
          :tonight="recipe.tonight"
          :cards="read"
        />
      </li>
      <li v-if="recipe.tonight">
        <h3>
          <span class="num">{{ read.length ? 3 : 2 }}</span> {{ t('decks.recipe.tonight') }}
        </h3>
        <p class="tonight">{{ recipe.tonight }}</p>
      </li>
    </ol>

    <p v-if="logbook" class="see">
      <button
        type="button"
        data-testid="recipe-see"
        @click="emit('see', logbook.card.id, logbook.rows)"
      >
        <DeckFace :file="logbook.card.front" :alt="''" class="thumb" />
        <span>
          <b>{{ t('decks.recipe.seeIt') }}</b>
          {{ t('decks.recipe.seeItIn', { title: logbook.card.name }) }}
        </span>
      </button>
    </p>
  </article>
</template>

<style scoped>
.deck-recipe {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  max-width: 720px;
}
.back {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  border: 0;
  background: none;
  padding: 0;
  font: var(--type-ui-small);
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
  cursor: pointer;
}
.problem {
  margin: 0;
  font: var(--type-page-title);
  color: inherit;
}
.cause {
  margin: 0;
  font: var(--type-ui-body);
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
}
.steps {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-4, var(--space-3));
}
.steps h3 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0 0 var(--space-2);
  color: inherit;
}
.num {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  font: var(--type-ui-meta);
}
.read {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.read button {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  width: 140px;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  font: var(--type-ui-small);
  color: inherit;
  cursor: pointer;
}
.tonight {
  margin: 0;
  font: var(--type-ui-body);
  color: inherit;
}
.see {
  margin: 0;
}
.see button {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 6px 10px 6px 6px;
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk-ink) 9%, var(--deck-night));
  font: var(--type-ui-body);
  color: inherit;
  cursor: pointer;
  text-align: left;
}
.see .thumb {
  width: 36px;
  flex: none;
}
.see b {
  display: block;
}
</style>
