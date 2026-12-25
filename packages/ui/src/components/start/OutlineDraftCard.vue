<script setup lang="ts">
import { computed, inject } from 'vue'
import { WAITING_CARDS } from '../../composables/useWaitingCards'
import type { CardFace } from '../../stores/board'
import type { DraftScene } from '../../stores/outlineDraft'
import BoardCard from '../board/BoardCard.vue'

// One card of With AI's outline (OutlineDraftEditor), the Board's own card as the scene will be
// once kept. It works out what it shows only when its scene changes, and reads its number itself:
// a card added in chapter 1 renumbers every card after it, and their columns, drawn only when what
// they hold changes, are not drawn again for it.
const props = defineProps<{ scene: DraftScene; untitled: string; face?: CardFace }>()
const cards = inject(WAITING_CARDS)!
const shown = computed(() => cards.sceneOf(props.scene))
</script>

<template>
  <BoardCard
    :scene="shown"
    :number="cards.numberOf(scene)"
    :untitled="untitled"
    :face="face ?? 'all'"
  >
    <template v-for="(_, name) in $slots" #[name]="slot">
      <slot :name="name" v-bind="slot ?? {}" />
    </template>
  </BoardCard>
</template>
