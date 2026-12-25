<script setup lang="ts">
import { courseMinutes } from '@shiro/core'
import { Plus } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useCoursesStore } from '../../stores/courses'
import { useDecksStore } from '../../stores/decks'
import DeckBox from './DeckBox.vue'

// Home's shelf of decks (docs/decks.md): the decks the writer holds, standing as their boxes. It
// is not a store: it shows nothing until the first deck, and never a deck the writer does not hold.
const { t, n } = useI18n()
const decks = useDecksStore()
const courses = useCoursesStore()
const store = !!useBackend().store

const items = computed(() =>
  decks.packs.map((p) => {
    const e = decks.edition(p)
    const course = courses.forDeck(p.course)
    const minutes = course ? courseMinutes(courses.edition(course.course)) : 0
    const pr = decks.progress[p.id]
    return {
      pack: p,
      title: e.title,
      isNew: decks.isNew(p.id),
      // The welcome gift, until it is first opened (docs/onboarding/checklist.md).
      gift: p.play === 'practice',
      meta: minutes
        ? t('decks.shelf.metaCourse', { cards: n(e.total, 'count'), minutes }, e.total)
        : t('decks.shelf.meta', { cards: n(e.total, 'count') }, e.total),
      progress: pr ? Math.round((pr.done / Math.max(1, pr.of)) * 100) : null,
    }
  }),
)
</script>

<template>
  <section v-if="items.length" class="home-decks" data-testid="home-decks">
    <h2 class="t-section-title">
      {{ t('decks.shelf.title') }}
      <span class="count">{{ n(items.length, 'count') }}</span>
    </h2>
    <div class="row">
      <RouterLink
        v-for="d in items"
        :key="d.pack.id"
        :to="{ name: 'deck', params: { deckId: d.pack.id } }"
        class="deck-shelf-item"
        :data-deck="d.pack.id"
        :aria-label="t('decks.shelf.open', { title: d.title })"
      >
        <DeckBox :deck="d.pack" class="box" />
        <span class="name">
          <b>{{ d.title }}</b>
          <span v-if="d.isNew" class="new" :data-testid="d.gift ? 'deck-gift' : undefined">{{
            d.gift ? t('decks.shelf.gift') : t('decks.shelf.new')
          }}</span>
        </span>
        <span class="meta">
          <template v-if="d.progress !== null">{{
            t('decks.shelf.downloading', { percent: d.progress })
          }}</template>
          <template v-else>{{ d.meta }}</template>
        </span>
      </RouterLink>
      <RouterLink v-if="!store" :to="{ name: 'decks-add' }" class="add" data-testid="deck-add">
        <Plus :size="18" aria-hidden="true" />
        {{ t('decks.shelf.add') }}
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.home-decks {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.count {
  margin-left: 6px;
  color: var(--ink-faint);
  font-weight: 500;
}
.row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-6) 44px;
}
.deck-shelf-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 150px;
  color: var(--ink);
  text-decoration: none;
  border-radius: var(--radius-md);
}
.deck-shelf-item:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 6px;
}
.box {
  margin: 12px 0 10px 20px;
}
/* The badge sits beside a short title and drops under a long one, never squeezing either. */
.name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
  font: var(--type-ui-body-strong);
}
.new {
  flex: none;
  white-space: nowrap;
  font: var(--type-ui-label);
  color: var(--on-vermilion);
  background: var(--vermilion);
  border-radius: var(--radius-pill);
  padding: 1px 7px;
}
.meta {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.add {
  align-self: flex-start;
  margin-top: 90px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: var(--radius-pill);
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  text-decoration: none;
}
.add:hover {
  background: var(--rail);
  color: var(--ink);
}
@media (max-width: 699px) {
  .row {
    gap: var(--space-5) 24px;
  }
}
</style>
