<script setup lang="ts">
import { computed } from 'vue'

// Renders the `*italics*` that formatted references use, without HTML injection.
const props = defineProps<{ text: string }>()
const parts = computed(() =>
  props.text
    .split(/(\*[^*]+\*)/g)
    .map((p) =>
      p.startsWith('*') && p.endsWith('*') && p.length > 2
        ? { i: true, s: p.slice(1, -1) }
        : { i: false, s: p },
    ),
)
</script>

<template>
  <template v-for="(p, n) in parts" :key="n"
    ><em v-if="p.i">{{ p.s }}</em
    ><template v-else>{{ p.s }}</template></template
  >
</template>
