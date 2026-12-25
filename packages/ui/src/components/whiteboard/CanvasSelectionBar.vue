<script setup lang="ts">
import { langOf } from '@shiro/core'
import { actionTitle } from '@shiro/ai'
import type { Align } from '@shiro/core'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'

// What can be done with several cards picked on the canvas: line them up, space them out, tidy
// them, group them, take them off; and for scene cards, Analyze and Merge as on the Board.
const props = defineProps<{ count: number; scenes: string[]; canMerge: boolean }>()
const emit = defineEmits<{
  align: [how: Align]
  distribute: [axis: 'horizontal' | 'vertical']
  tidy: []
  group: []
  duplicate: []
  merge: []
  remove: []
  clear: []
}>()
const { t, locale } = useI18n()
const actions = useActionsStore()
const ai = useAiStore()
const analyze = computed(() =>
  ai.toolsOff || !props.scenes.length
    ? []
    : actions.on('analyze', 'analyze').filter((a) => a.input.scopes.includes('scene')),
)
const ALIGN: [Align, string][] = [
  ['left', 'alignLeft'],
  ['centre', 'alignCentre'],
  ['right', 'alignRight'],
  ['top', 'alignTop'],
  ['middle', 'alignMiddle'],
  ['bottom', 'alignBottom'],
]
</script>

<template>
  <div
    class="bar"
    role="toolbar"
    :aria-label="t('whiteboard.pickedBar', { n: count })"
    data-testid="canvas-picked"
  >
    <span class="count">{{ t('whiteboard.pickedBar', { n: count }) }}</span>
    <DropdownMenuRoot>
      <DropdownMenuTrigger class="shiro-button">{{ t('whiteboard.align') }}</DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu" side="top" :side-offset="6">
          <DropdownMenuItem
            v-for="[how, key] in ALIGN"
            :key="how"
            class="shiro-menu-item"
            @select="emit('align', how)"
            >{{ t(`whiteboard.${key}`) }}</DropdownMenuItem
          >
          <DropdownMenuSeparator class="shiro-menu-sep" />
          <DropdownMenuItem
            class="shiro-menu-item"
            :disabled="count < 3"
            @select="emit('distribute', 'horizontal')"
            >{{ t('whiteboard.distributeH') }}</DropdownMenuItem
          >
          <DropdownMenuItem
            class="shiro-menu-item"
            :disabled="count < 3"
            @select="emit('distribute', 'vertical')"
            >{{ t('whiteboard.distributeV') }}</DropdownMenuItem
          >
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <button type="button" class="shiro-button" @click="emit('tidy')">
      {{ t('whiteboard.tidy') }}
    </button>
    <button type="button" class="shiro-button" @click="emit('group')">
      {{ t('whiteboard.group') }}
    </button>
    <button type="button" class="shiro-button" @click="emit('duplicate')">
      {{ t('whiteboard.duplicate') }}
    </button>
    <DropdownMenuRoot v-if="analyze.length">
      <DropdownMenuTrigger class="shiro-button">{{ t('inline.analyze') }}</DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu" side="top" :side-offset="6">
          <DropdownMenuItem
            v-for="a in analyze"
            :key="a.key"
            class="shiro-menu-item"
            @select="actions.start(a, { scene: scenes[0] }, 'scene', [...scenes])"
            >{{ actionTitle(a, langOf(locale)) }}</DropdownMenuItem
          >
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
    <button v-if="canMerge" type="button" class="shiro-button" @click="emit('merge')">
      {{ t('board.merge') }}
    </button>
    <button type="button" class="shiro-button" @click="emit('remove')">
      {{ t('whiteboard.remove') }}
    </button>
    <button type="button" class="shiro-button" @click="emit('clear')">
      {{ t('board.clearChosen') }}
    </button>
  </div>
</template>

<style scoped>
.bar {
  position: absolute;
  left: 50%;
  bottom: 16px;
  z-index: 4;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 8px;
  width: max-content;
  max-width: calc(100% - 32px);
  padding: 6px 8px 6px 16px;
  transform: translateX(-50%);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  color: var(--ink);
}
.count {
  margin-right: 4px;
  white-space: nowrap;
}
</style>
