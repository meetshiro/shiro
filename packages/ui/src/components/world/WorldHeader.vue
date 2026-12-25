<script setup lang="ts">
import { Settings } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../../stores/workspace'

// World and Research header: "Facts as of" with the book stepper in a series. New lives at the top of
// the outline (WorldNew), Scan for World on the Review queue's row, beside the count it feeds, and
// the claims that need a source on the Claims folder's page. The project's name is left out: the
// outline and the page already say where we are.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const books = computed(() => workspace.series?.members.filter((m) => m.kind === 'book') ?? [])
const router = useRouter()
/** A Carnet has no lens switcher: its settings open from here (docs/specs/2026-12-06-carnet.md). */
const carnet = computed(() => {
  void workspace.version
  return !!workspace.vault?.isCarnet
})
function openSettings() {
  if (!workspace.currentId) return
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'publish' },
    query: { section: 'details' },
  })
}
</script>

<template>
  <div class="world-header">
    <button
      v-if="carnet"
      type="button"
      class="shiro-button carnet-settings"
      :title="t('carnet.settings.title')"
      data-testid="carnet-settings"
      @click="openSettings"
    >
      <Settings :size="14" :stroke-width="1.8" aria-hidden="true" />
      {{ t('carnet.settings.title') }}
    </button>
    <div v-if="books.length > 1" class="asof" role="radiogroup" :aria-label="t('world.factsAsOf')">
      <span class="label">{{ t('world.factsAsOf') }}</span>
      <button
        v-for="(b, i) in books"
        :key="b.folder"
        type="button"
        role="radio"
        :aria-checked="workspace.asOfBook === i + 1"
        :class="{ on: workspace.asOfBook === i + 1 }"
        :title="b.title"
        @click="workspace.asOfBook = i + 1"
      >
        {{ t('world.book', { n: i + 1 }) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
/* As on the Board: when its controls are wider than the room beside the panels, the header scrolls on
   its own, and the buttons keep their shape. Its full height keeps focus rings unclipped. */
.world-header {
  display: flex;
  align-items: center;
  align-self: stretch;
  gap: 10px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
  white-space: nowrap;
}
.world-header::-webkit-scrollbar {
  display: none;
}
.world-header > * {
  flex: none;
}
.asof {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-right: 8px;
}
.label {
  margin-right: 8px;
  font: var(--type-ui-body);
  font-weight: 500;
  color: var(--ink);
}
.asof button {
  border: 0;
  padding: 4px 9px;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.asof button:hover {
  background: var(--hover);
}
.asof button.on {
  background: var(--sheet-sunken);
  color: var(--ink);
  font-weight: 500;
}
</style>
