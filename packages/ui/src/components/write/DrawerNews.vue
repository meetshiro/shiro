<script setup lang="ts">
import { sceneBeatList } from '@shiro/core'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { beatChanges } from '../../composables/agentNews'
import { useBeatCounts, useSceneNews } from '../../composables/useSceneNews'
import { useWorkspaceStore } from '../../stores/workspace'
import AgentFace from './AgentFace.vue'

/**
 * The drawer is closed and an outside agent changed details of the scene open (its beats, its
 * synopsis, a status): a small tab under the drawer's button says so, in the agent's colour, with
 * its face. It opens wide as the change lands, "Beats · 3 new", then rests as the face alone; a
 * click opens the drawer where the change is. It goes when the writer has looked (agentNews).
 */
const props = defineProps<{ scene: string }>()
const workspace = useWorkspaceStore()
const { item, by, tone, details, line, show } = useSceneNews(() => props.scene)

const beatCounts = useBeatCounts()
/** Beats alone: counted, since the drawer is not there to show which. */
const counts = computed(() => {
  const i = item.value
  const f = i?.fields.beats
  if (!f || i!.details.length !== 1) return ''
  void workspace.version
  const node = workspace.vault?.node(props.scene)
  return node ? beatCounts(beatChanges(f.from, sceneBeatList(node))) : ''
})
const text = computed(() => {
  if (!details.value.length) return ''
  const names = details.value.join(', ')
  return counts.value ? `${names} · ${counts.value}` : names
})

// Wide for a moment whenever something new lands, then the face alone.
const WIDE_MS = 8000
const wide = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => (text.value ? `${props.scene}:${item.value?.at}` : ''),
  (key) => {
    clearTimeout(timer)
    wide.value = !!key
    if (key) timer = setTimeout(() => (wide.value = false), WIDE_MS)
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <button
    v-if="text"
    type="button"
    class="drawer-news"
    :class="{ wide }"
    :data-agent="tone"
    :title="line"
    :aria-label="line"
    data-testid="drawer-news"
    @click="show"
  >
    <AgentFace :name="by" :size="18" />
    <span class="dn-text" aria-hidden="true">{{ text }}</span>
  </button>
</template>

<style scoped>
/* Under the drawer's button, on its right edge: the drawer opens from there. */
.drawer-news {
  position: absolute;
  top: calc((var(--sheet-header-h, 52px) - 32px) / 2 + 38px);
  right: 12px;
  z-index: 9;
  display: inline-flex;
  align-items: center;
  max-width: min(300px, calc(100% - 24px));
  height: 28px;
  padding: 0 5px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--agent) 14%, var(--sheet));
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--agent) 32%, transparent);
  color: color-mix(in srgb, var(--agent) 62%, var(--ink));
  font: var(--type-ui-label);
  cursor: pointer;
  animation: drawer-news-in 320ms var(--ease) both;
}
.dn-text {
  max-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  opacity: 0;
  transition:
    max-width 320ms var(--ease),
    opacity 200ms var(--ease),
    margin 320ms var(--ease);
}
.drawer-news.wide .dn-text,
.drawer-news:hover .dn-text,
.drawer-news:focus-visible .dn-text {
  max-width: 250px;
  margin: 0 6px 0 7px;
  opacity: 1;
}
.drawer-news:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
@keyframes drawer-news-in {
  from {
    opacity: 0;
    transform: translateX(8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .drawer-news {
    animation: none;
  }
  .dn-text {
    transition: none;
  }
}
</style>
