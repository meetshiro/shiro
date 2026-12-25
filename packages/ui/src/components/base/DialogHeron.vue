<script setup lang="ts">
import BrandArt, { type BrandArtName } from './BrandArt.vue'

// The heron on a dialog (docs: brand, the heron): standing on its top edge (`perch`, the dialog lets
// it show above itself with `overflow: visible`), or small in the top right corner of a dialog that
// scrolls. Only for moments, never for working tools. Each change of drawing starts afresh, and with
// reduced motion BrandArt shows the resting frame.
withDefaults(defineProps<{ name: BrandArtName; place?: 'perch' | 'corner' | 'card' }>(), {
  place: 'perch',
})
</script>

<template>
  <span class="dialog-heron" :class="place" aria-hidden="true" data-testid="dialog-heron">
    <BrandArt :key="name" :name="name" />
  </span>
</template>

<style scoped>
.dialog-heron {
  position: absolute;
  color: var(--ink);
  pointer-events: none;
  line-height: 0;
}
.dialog-heron :deep(.art) {
  width: 100%;
  height: 100%;
}
/* The drawing leaves a little room under its feet: at these sizes they rest on the edge. */
.perch {
  right: 28px;
  top: -81px;
  width: 92px;
  height: 88px;
}
.card {
  right: 20px;
  top: -58px;
  width: 66px;
  height: 63px;
}
.corner {
  right: 18px;
  top: 8px;
  width: 50px;
  height: 48px;
}
</style>
