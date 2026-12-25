<script setup lang="ts">
import type { PaidPlan } from '@shiro/core'
import { computed, useId } from 'vue'
import { planScene } from '../../plans/scene'

/**
 * A plan's ink-wash landscape (plans/scene.ts, the same drawing the website's pricing page
 * shows). Drawn in `currentColor`, so it follows Paper, Ink and true black.
 */
const props = defineProps<{ plan: PaidPlan | 'free' }>()

const uid = useId()
// Markup built here from constants, never from the writer's text.
const svg = computed(() => planScene(props.plan, uid))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -->
  <span class="plan-scene-box" v-html="svg" />
</template>

<style scoped>
.plan-scene-box {
  display: block;
  width: 100%;
  height: 100%;
}
.plan-scene-box :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
