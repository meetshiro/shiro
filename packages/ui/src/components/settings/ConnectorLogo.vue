<script setup lang="ts">
import { FolderOpen, Highlighter, Plug } from 'lucide-vue-next'
import type { ConnectorPreset } from '../../stores/connectors'

// A connector's mark, bundled so the settings page never fetches anything. Zotero, Notion and
// Dropbox are monochrome paths from simple-icons 15.0.0 (CC0); the marks are their owners'
// trademarks, shown only to name the service. Readwise, which simple-icons lacks, and the research
// folder take a Lucide icon; every other connector the plug.
const props = withDefaults(defineProps<{ preset?: ConnectorPreset['id']; size?: number }>(), {
  preset: undefined,
  size: 16,
})

const MARKS: Partial<Record<ConnectorPreset['id'], string>> = {
  dropbox:
    'M6 1.807L0 5.629l6 3.822 6.001-3.822L6 1.807zM18 1.807l-6 3.822 6 3.822 6-3.822-6-3.822zM0 13.274l6 3.822 6.001-3.822L6 9.452l-6 3.822zM18 9.452l-6 3.822 6 3.822 6-3.822-6-3.822zM6 18.371l6.001 3.822 6-3.822-6-3.822L6 18.371z',
  zotero: 'M21.231 2.462 7.18 20.923h14.564V24H2.256v-2.462L16.308 3.076H2.975V0h18.256v2.462z',
  notion:
    'M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z',
}
</script>

<template>
  <svg
    v-if="props.preset && MARKS[props.preset]"
    class="connector-logo"
    :width="props.size"
    :height="props.size"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    :data-logo="props.preset"
  >
    <path :d="MARKS[props.preset]" />
  </svg>
  <Highlighter
    v-else-if="props.preset === 'readwise'"
    class="connector-logo"
    :size="props.size"
    :stroke-width="1.8"
    aria-hidden="true"
    data-logo="readwise"
  />
  <FolderOpen
    v-else-if="props.preset === 'folder'"
    class="connector-logo"
    :size="props.size"
    :stroke-width="1.8"
    aria-hidden="true"
    data-logo="folder"
  />
  <Plug v-else class="connector-logo" :size="props.size" :stroke-width="1.8" aria-hidden="true" />
</template>

<style scoped>
.connector-logo {
  flex: none;
}
</style>
