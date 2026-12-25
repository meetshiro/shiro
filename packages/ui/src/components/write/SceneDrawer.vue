<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PANEL_WIDTHS, useUiStore } from '../../stores/ui'
import ResizeGrip from '../base/ResizeGrip.vue'

// What the panel of what the sheet shows slides in and out with. The box animates its width while the
// panel inside keeps its own, so nothing in it re-wraps on the way. It slides when the writer opens or
// closes it: going to another lens brings a different panel, in the same place, with no movement.
// Its left edge is a grip (ResizeGrip): the width is the drawer's, whichever panel it holds.
// `slide` animates every open and close (a drawer outside Write, as AI history's). `cue` changes
// whenever the writer opens or closes it where they are, which `ui.scenePage` does not tell on the
// Board (a card picked, the project's panel).
const props = defineProps<{ open: boolean; slide?: boolean; cue?: number }>()
const ui = useUiStore()
const { t } = useI18n()
const moving = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  [() => ui.scenePage, () => props.cue],
  () => {
    moving.value = true
    clearTimeout(timer)
    timer = setTimeout(() => (moving.value = false), 600)
  },
  { flush: 'sync' },
)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <Transition name="scene-drawer" :css="moving || props.slide">
    <div
      v-if="open"
      class="scene-drawer"
      :style="{ '--drawer-width': `min(${ui.panelWidth('drawer')}px, calc(50 * var(--vw)))` }"
    >
      <ResizeGrip
        side="start"
        :width="ui.panelWidth('drawer')"
        :min="PANEL_WIDTHS.drawer.min"
        :max="PANEL_WIDTHS.drawer.max"
        :initial="PANEL_WIDTHS.drawer.default"
        :label="t('panels.resizeDrawer')"
        quiet
        data-testid="drawer-grip"
        @update:width="ui.setPanelWidth('drawer', $event)"
      />
      <slot />
    </div>
  </Transition>
</template>

<style scoped>
.scene-drawer {
  position: relative;
  flex: none;
  display: flex;
  width: var(--drawer-width);
  background: var(--sheet);
}
.drawer-over .scene-drawer {
  box-shadow: var(--shadow-float);
}
.scene-drawer-enter-active,
.scene-drawer-leave-active {
  overflow: hidden;
  transition: width var(--dur-drawer) var(--ease);
}
.scene-drawer-enter-from,
.scene-drawer-leave-to {
  width: 0;
}
/* A phone: the panel inside is a bottom sheet of its own. */
@media (max-width: 699px) {
  .scene-drawer {
    display: contents;
  }
  .scene-drawer-enter-active,
  .scene-drawer-leave-active {
    transition: none;
  }
}
</style>
