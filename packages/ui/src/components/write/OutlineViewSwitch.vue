<script setup lang="ts">
import { AlignLeft, ListTree } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTooltip } from '../../composables/useTooltip'
import { useUiStore } from '../../stores/ui'
import Tooltip from '../base/Tooltip.vue'

// The small button at the top of the manuscript outline that turns it from lines into a tree and
// back. Its tooltip is teleported to the body, so the button is the component's only element. The choice is the writer's, on this device, and Settings › Editor shows it too.
const { t } = useI18n()
const ui = useUiStore()
const tree = computed(() => ui.editor.outline === 'tree')
const label = computed(() => (tree.value ? t('write.outlineAs.lines') : t('write.outlineAs.tree')))
const tip = useTooltip()
function flip() {
  tip.dismiss()
  ui.setEditor({ outline: tree.value ? 'lines' : 'tree' })
}
</script>

<template>
  <button
    type="button"
    class="outline-switch tap"
    :aria-label="label"
    :aria-describedby="tip.anchor.value ? tip.id : undefined"
    data-testid="outline-switch"
    v-on="tip.on"
    @click="flip"
  >
    <component
      :is="tree ? AlignLeft : ListTree"
      :size="14"
      :stroke-width="1.8"
      aria-hidden="true"
    />
    <Tooltip :id="tip.id" :anchor="tip.anchor.value" :label="label" />
  </button>
</template>

<style scoped>
.outline-switch {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-muted);
}
.outline-switch:hover {
  background: var(--nav-hover);
  color: var(--ink);
}
</style>
