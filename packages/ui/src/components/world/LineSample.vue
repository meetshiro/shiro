<script setup lang="ts">
import type { RelationLine } from '@shiro/core'

// A short length of a relationship line as the map draws it: its colour, weight and dash. Used
// beside a relationship in the Focus panel and in the add form's lists and preview.
withDefaults(defineProps<{ line: RelationLine; width?: number }>(), { width: 20 })
</script>

<template>
  <svg class="line-sample" :class="`l-${line}`" :width="width" height="6" aria-hidden="true">
    <line x1="1" y1="3" :x2="width - 1" y2="3" />
  </svg>
</template>

<style scoped>
.line-sample {
  flex: none;
}
line {
  stroke: var(--c);
  stroke-width: var(--w);
  stroke-dasharray: var(--dash);
  stroke-linecap: round;
}
.l-kin {
  --c: var(--ink);
  --w: 3;
  --dash: none;
}
.l-love {
  --c: var(--label-plum);
  --w: 2;
  --dash: none;
}
.l-allies {
  --c: var(--label-moss);
  --w: 2;
  --dash: 6 3;
}
.l-enemies {
  --c: var(--label-vermilion);
  --w: 2;
  --dash: 4 3;
}
.l-groups {
  --c: var(--label-slate);
  --w: 2;
  --dash: 1 4;
}
.l-other {
  --c: var(--ink-faint);
  --w: 1.5;
  --dash: none;
}
</style>
