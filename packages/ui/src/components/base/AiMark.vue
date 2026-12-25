<script setup lang="ts">
import BrandArt from './BrandArt.vue'

// Shiro's mark on everything that runs the AI (docs/design, "AI actions"): the small ensō in the AI
// colour, never a generic sparkles icon. It takes a lucide icon's props, so it drops in wherever an
// icon component goes (menus, ⌘K rows, toolbars); `stroke-width` is accepted and ignored. `busy`
// turns it into the thinking ensō.
const props = withDefaults(
  defineProps<{ size?: number | string; strokeWidth?: number | string; busy?: boolean }>(),
  { size: 16, strokeWidth: undefined, busy: false },
)
const px = (v: number | string) => (typeof v === 'number' ? `${v}px` : v)
</script>

<template>
  <BrandArt
    :name="props.busy ? 'thinking' : 'enso-small'"
    class="ai-mark"
    :style="{ width: px(props.size), height: px(props.size) }"
    data-ai-mark
  />
</template>

<style scoped>
/* Always the AI colour: menus and lists colour their icons, and this one must not follow them. */
.ai-mark,
.ai-mark :deep(svg) {
  color: var(--ai) !important;
}
</style>
