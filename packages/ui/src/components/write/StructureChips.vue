<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStructuresStore } from '../../stores/structures'
import StructurePicker from '../structures/StructurePicker.vue'
import AddFromTemplateDialog from '../templates/AddFromTemplateDialog.vue'

// Want a structure? (10A): under an empty book's title page with no structure, three of the
// usual shapes, the full picker and Add from a template. One click sets it; Settings › Project › Structure
// changes or removes it. Gone once the book has a structure.
const { t } = useI18n()
const structures = useStructuresStore()
const OFFER = ['three-act', 'save-the-cat', 'heros-journey']
const offer = computed(() =>
  OFFER.flatMap((id) => structures.books.filter((s) => s.id === id).slice(0, 1)),
)
const picking = ref(false)
const adding = ref(false)
</script>

<template>
  <div class="structure-chips" data-testid="structure-chips" @pointerdown.stop @keydown.stop>
    <span class="ask">{{ t('templates.addFromTemplate.want') }}</span>
    <button
      v-for="s in offer"
      :key="s.id"
      type="button"
      class="chip"
      :data-structure="s.id"
      @click="structures.setBook(s)"
    >
      {{ s.name }}
    </button>
    <button type="button" class="chip" @click="picking = true">
      {{ t('structures.choose') }}
    </button>
    <button type="button" class="chip" data-testid="chips-add-from-template" @click="adding = true">
      {{ t('templates.addFromTemplate.open') }}
    </button>
    <StructurePicker v-model:open="picking" :current="null" @pick="structures.setBook($event)" />
    <AddFromTemplateDialog v-model:open="adding" />
  </div>
</template>

<style scoped>
.structure-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: var(--space-2);
  font-family: var(--font-sans);
}
.ask {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  margin-right: 2px;
}
.chip {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.chip:hover {
  border-color: var(--field-edge-hover);
  color: var(--ink);
}
</style>
