<script setup lang="ts">
import { computed } from 'vue'
import { useMediaUrls } from '../../composables/useMediaUrl'
import { useWorkspaceStore } from '../../stores/workspace'

// A character's picture as a small round avatar before its name in World's outline. A character
// without one, listed beside others that have one, gets the first letter of its name in the same
// circle, so every name in the folder starts at the same place.
const props = defineProps<{ name: string; path?: string }>()
const workspace = useWorkspaceStore()
const paths = computed(() => (props.path ? [props.path] : []))
const urls = useMediaUrls(() => workspace.world?.fs, paths)
const initial = computed(() => {
  const word = props.name.split(/\s+/).find((p) => /^\p{L}/u.test(p))
  return word ? word[0]!.toLocaleUpperCase() : ''
})
</script>

<template>
  <!-- The letter is drawn by CSS, so the row's text stays the character's name alone. -->
  <span
    class="avatar"
    :data-initial="path ? undefined : initial"
    aria-hidden="true"
    data-testid="outline-avatar"
    ><img v-if="path && urls[path]" :src="urls[path]" alt=""
  /></span>
</template>

<style scoped>
.avatar {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-right: 8px;
  vertical-align: top;
  overflow: hidden;
  border-radius: 50%;
  background: var(--sheet-sunken);
  color: var(--ink-faint);
  font: var(--type-ui-caption);
  font-size: 10px;
  line-height: 1;
}
.avatar[data-initial]::before {
  content: attr(data-initial);
}
.avatar img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
