<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { fromPointer } from '../../uiZoom'

// A menu opened at a point rather than from a control: the text's right-click menu, where the
// editor decides what was clicked before any menu shows. An invisible anchor sits at the point,
// so the rows are the same reka items (MenuRow, OpenItems) as every other menu. The point is the
// pointer's (clientX, clientY), which a larger interface size counts in other pixels than a style.
const props = defineProps<{ x: number; y: number; label: string; testid?: string }>()
const emit = defineEmits<{ close: [] }>()
const at = computed(() => ({
  left: `${fromPointer(props.x)}px`,
  top: `${fromPointer(props.y)}px`,
}))
</script>

<template>
  <DropdownMenuRoot :open="true" :modal="false" @update:open="(o) => !o && emit('close')">
    <Teleport to="body">
      <DropdownMenuTrigger as-child>
        <span class="point-anchor" :style="at" aria-hidden="true" tabindex="-1" />
      </DropdownMenuTrigger>
    </Teleport>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu"
        align="start"
        :side-offset="2"
        :aria-label="label"
        :data-testid="testid"
        @close-auto-focus.prevent
      >
        <slot />
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.point-anchor {
  position: fixed;
  width: 0;
  height: 0;
  pointer-events: none;
}
</style>
