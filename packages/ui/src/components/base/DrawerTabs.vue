<script setup lang="ts">
import { computed, type Component } from 'vue'
import { useTooltip } from '../../composables/useTooltip'
import Tooltip from './Tooltip.vue'

/** One tab: an icon with its name as the label and tooltip; `has` marks a tool with content. */
export interface DrawerTab {
  id: string
  label: string
  icon: Component
  /** A dot: there is something in this tool. */
  has?: boolean
  /** The tooltip's second line: what the tool is for. */
  hint?: string
  /** The tooltip's last line: what is in it now ("3 notes"). */
  status?: string
  testid?: string
}

// The icon tabs at the top of a drawer (a scene's, a World entry's). Every tab is the same fixed
// slot, packed to the left, so drawers look alike whatever their number of tools; when there are
// more than fit, the row scrolls.
const props = defineProps<{ tabs: DrawerTab[]; active: string; label: string }>()
const emit = defineEmits<{ select: [id: string] }>()

const tip = useTooltip()
const tipped = computed(() => props.tabs.find((x) => tip.anchor.value?.dataset.tab === x.id))
</script>

<template>
  <div class="drawer-tabs" role="tablist" :aria-label="label">
    <button
      v-for="x in tabs"
      :key="x.id"
      type="button"
      role="tab"
      class="tab"
      :class="{ on: active === x.id, has: x.has }"
      :aria-selected="active === x.id"
      :aria-label="x.label"
      :aria-describedby="tipped?.id === x.id ? tip.id : undefined"
      :data-tab="x.id"
      :data-testid="x.testid"
      v-on="tip.on"
      @click="emit('select', x.id)"
    >
      <component :is="x.icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
      <i v-if="x.has && active !== x.id" class="dot" aria-hidden="true" />
    </button>
    <Tooltip
      :id="tip.id"
      :anchor="tipped ? tip.anchor.value : null"
      :label="tipped?.label ?? ''"
      :hint="tipped?.hint"
      :status="tipped?.status"
    />
  </div>
</template>

<style scoped>
.drawer-tabs {
  flex: none;
  display: flex;
  gap: 2px;
  padding: 0 var(--space-2);
  padding-block: 2px;
  overflow-x: auto;
  scrollbar-width: none;
}
.drawer-tabs::-webkit-scrollbar {
  display: none;
}
.tab {
  position: relative;
  flex: 0 0 40px;
  display: grid;
  place-items: center;
  height: 32px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
}
/* The lit tab is filled like a selected row in a side list, with no line under the row. */
.tab:hover {
  background: var(--nav-hover);
  color: var(--ink);
}
.tab.has {
  color: var(--ink-muted);
}
.tab.on {
  background: var(--nav-selected);
  color: var(--ink);
}
.dot {
  position: absolute;
  top: 6px;
  right: 5px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink);
}
</style>
