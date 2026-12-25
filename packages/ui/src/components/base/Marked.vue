<script setup lang="ts">
import { computed } from 'vue'
import { markRuns } from './marks'

// A line of a long card's copy with its marks drawn (marks.ts): bold ink, italics, and the
// app's highlight for the phrase that matters most, so the card can be scanned at a glance.
const props = defineProps<{ text: string }>()
const runs = computed(() => markRuns(props.text))
</script>

<template>
  <template v-for="(r, i) in runs" :key="i"
    ><strong v-if="r.as === 'strong'" class="marked">{{ r.part }}</strong
    ><em v-else-if="r.as === 'em'" class="marked">{{ r.part }}</em
    ><mark v-else-if="r.as === 'mark'" class="marked">{{ r.part }}</mark
    ><template v-else>{{ r.part }}</template></template
  >
</template>

<style scoped>
/* Bold in the card's full ink (a painted card's --on, else the page's ink), over muted lines. */
strong.marked {
  color: var(--on, var(--ink));
  font-weight: 600;
}
em.marked {
  font-style: italic;
}
/* As the app draws a highlight (ClipArticle.vue) and the website marks its copy: the pastel in
   both themes, with the dark of print over it, so it reads the same on Paper, Ink and the
   painted cards. */
mark.marked {
  padding: 1px 3px;
  margin-inline: -1px;
  border-radius: 3px;
  background: var(--highlight-check);
  color: var(--print-ink);
  box-decoration-break: clone;
  -webkit-box-decoration-break: clone;
}
</style>
