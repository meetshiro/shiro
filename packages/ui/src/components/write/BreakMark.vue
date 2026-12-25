<script setup lang="ts">
import { ornamentSvgInline, type BreakLook } from '@shiro/core'
import { Image } from 'lucide-vue-next'

// A small drawing of a section break's look: its ornament, its text, or a blank line.
defineProps<{ look: BreakLook }>()
</script>

<template>
  <!-- eslint-disable vue/no-v-html -->
  <span
    v-if="look.kind === 'ornament'"
    class="break-mark orn"
    aria-hidden="true"
    v-html="ornamentSvgInline(look.ornament)"
  />
  <!-- eslint-enable vue/no-v-html -->
  <span v-else-if="look.kind === 'image'" class="break-mark" aria-hidden="true">
    <Image :size="16" :stroke-width="1.8" />
  </span>
  <span v-else-if="look.text.trim()" class="break-mark txt" aria-hidden="true">{{
    look.text
  }}</span>
  <span v-else class="break-mark blank" aria-hidden="true" />
</template>

<style scoped>
.break-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  color: currentColor;
}
/* An ornament keeps its proportions and shrinks to the space it has. */
.orn {
  font-size: 9px;
}
.orn :deep(svg) {
  display: block;
  max-width: 100%;
  height: auto;
}
.txt {
  font-family: var(--font-serif);
  font-size: 17px;
  line-height: 1;
  white-space: pre;
}
.blank {
  width: 28px;
  height: 0;
  border-top: 1px dashed var(--line-control);
}
</style>
