<script setup lang="ts">
import { computed } from 'vue'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorkspaceStore } from '../../stores/workspace'

// A picture's file as a small square before its name in the outline (docs/world/pictures.md).
const props = defineProps<{ path: string }>()
const workspace = useWorkspaceStore()
const paths = computed(() => [props.path])
const urls = useMediaUrls(() => workspace.world?.fs, paths)
</script>

<template>
  <span class="thumb" aria-hidden="true"><img v-if="urls[path]" :src="urls[path]" alt="" /></span>
</template>

<style scoped>
.thumb {
  display: inline-block;
  width: 16px;
  height: 16px;
  margin-right: 8px;
  overflow: hidden;
  border-radius: 3px;
  background: var(--paper-sunken);
  vertical-align: -3px;
}
.thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
