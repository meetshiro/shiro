<script setup lang="ts">
import type { Spelling } from '@shiro/core'
import { computed, useId } from 'vue'

/**
 * The flag of a spelling's region, as a small disc (picks 2026-11-25). A spelling is a place's
 * (American, Swiss French), so its flag says something true; a language as a whole keeps its name
 * with no flag. Drawn here rather than as emoji, which Windows shows as two letters. Simplified to
 * read at 16px: stripes, crosses and one mark, with a hairline ring so the white ones keep an
 * edge on a white sheet. Decorative: the spelling's name always stands beside it.
 */
const props = withDefaults(defineProps<{ spelling: Spelling | string; size?: number }>(), {
  size: 16,
})
const clip = `flag-${useId().replace(/[^a-zA-Z0-9-]/g, '-')}`

const h3 = (a: string, b: string, c: string) =>
  `<rect width="24" height="8" fill="${a}"/><rect y="8" width="24" height="8" fill="${b}"/><rect y="16" width="24" height="8" fill="${c}"/>`
const v3 = (a: string, b: string, c: string) =>
  `<rect width="8" height="24" fill="${a}"/><rect x="8" width="8" height="24" fill="${b}"/><rect x="16" width="8" height="24" fill="${c}"/>`
const UNION =
  '<rect width="24" height="24" fill="#012169"/><path d="M0 0l24 24M24 0 0 24" stroke="#fff" stroke-width="4.8"/><path d="M0 0l24 24M24 0 0 24" stroke="#C8102E" stroke-width="1.6"/><path d="M12 0v24M0 12h24" stroke="#fff" stroke-width="6"/><path d="M12 0v24M0 12h24" stroke="#C8102E" stroke-width="3.4"/>'
const MAPLE =
  '<path fill="#D52B1E" d="M12 5.5l1.1 2.2 1.4-.6-.5 3.2 1.9-1.8.5 1.4 1.7-.3-.7 2.1 1 .6-3.4 2.5.3 1.2-2.9-.4V18h-.8v-2.4l-2.9.4.3-1.2-3.4-2.5 1-.6-.7-2.1 1.7.3.5-1.4 1.9 1.8-.5-3.2 1.4.6z"/>'
const CANADA = `<rect width="24" height="24" fill="#fff"/><rect width="6.5" height="24" fill="#D52B1E"/><rect x="17.5" width="6.5" height="24" fill="#D52B1E"/><g transform="translate(12 12.4) scale(1.35) translate(-12 -12)">${MAPLE}</g>`
const SWISS =
  '<rect width="24" height="24" fill="#DA291C"/><path fill="#fff" d="M10 5h4v5h5v4h-5v5h-4v-5H5v-4h5z"/>'
function stars() {
  let s = '<rect width="24" height="24" fill="#fff"/>'
  for (let i = 0; i < 13; i += 2)
    s += `<rect y="${((i * 24) / 13).toFixed(2)}" width="24" height="${(24 / 13).toFixed(2)}" fill="#B22234"/>`
  return `${s}<rect width="11" height="12.9" fill="#3C3B6E"/><g fill="#fff"><circle cx="3" cy="3" r=".8"/><circle cx="7" cy="3" r=".8"/><circle cx="5" cy="6.4" r=".8"/><circle cx="9" cy="6.4" r=".8"/><circle cx="3" cy="9.8" r=".8"/><circle cx="7" cy="9.8" r=".8"/></g>`
}
const REGIONS: Record<string, string> = {
  US: stars(),
  GB: UNION,
  CA: CANADA,
  AU: `<rect width="24" height="24" fill="#012169"/><svg width="12" height="12" viewBox="0 0 24 24">${UNION}</svg><g fill="#fff"><circle cx="6" cy="18" r="1.8"/><circle cx="18" cy="6" r="1.1"/><circle cx="21" cy="11.5" r="1.1"/><circle cx="15.5" cy="12.5" r="1"/><circle cx="18" cy="19" r="1.2"/></g>`,
  FR: v3('#002654', '#fff', '#CE1126'),
  BE: v3('#111', '#FAE042', '#ED2939'),
  CH: SWISS,
  DE: h3('#111', '#DD0000', '#FFCE00'),
  AT: h3('#C8102E', '#fff', '#C8102E'),
  ES: '<rect width="24" height="24" fill="#F1BF00"/><rect width="24" height="6" fill="#AA151B"/><rect y="18" width="24" height="6" fill="#AA151B"/>',
  MX: `${v3('#006847', '#fff', '#CE1126')}<circle cx="12" cy="12" r="2" fill="#8C5A2B"/>`,
  AR: `${h3('#74ACDF', '#fff', '#74ACDF')}<circle cx="12" cy="12" r="2" fill="#F6B40E"/>`,
}
const region = computed(() => String(props.spelling).split('-')[1]?.toUpperCase() ?? '')
/** Fixed markup from the table above, never the writer's: safe to set as HTML. */
const art = computed(() => REGIONS[region.value] ?? '')
</script>

<template>
  <svg
    v-if="art"
    class="spelling-flag"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    aria-hidden="true"
    :data-flag="region"
  >
    <defs>
      <clipPath :id="clip"><circle cx="12" cy="12" r="11" /></clipPath>
    </defs>
    <!-- eslint-disable-next-line vue/no-v-html -- fixed flag drawings from REGIONS, never the writer's -->
    <g :clip-path="`url(#${clip})`" v-html="art" />
    <circle class="ring" cx="12" cy="12" r="10.75" />
  </svg>
</template>

<style scoped>
.spelling-flag {
  flex: none;
  display: block;
}
.ring {
  fill: none;
  stroke: color-mix(in srgb, var(--ink) 16%, transparent);
  stroke-width: 0.5;
}
</style>
