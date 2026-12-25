<script setup lang="ts">
import type { ModelRef } from '@shiro/ai'
import { Check, ChevronDown, Plus } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { ref, watch } from 'vue'
import { useAiStore } from '../../../stores/ai'
import ModelList from '../../shell/ModelList.vue'
import { sourceOf } from '../../shell/modelSources'
import SourceIcon from '../../shell/SourceIcon.vue'

/**
 * A model chip that opens the model menu with its source filter (Settings › AI). The chip shows
 * the model with its source's mark. A row set apart wears an indigo ring (pick 6A); one that
 * follows its category reads "Same" in grey, and its menu offers to go back to it.
 */
const props = withDefaults(
  defineProps<{
    value: ModelRef | null
    label: string
    /** Shown instead of a model, quietly: "Same", "Off", "Add a fallback". */
    placeholder?: string
    /** The chip of a row set apart on a model of its own. */
    ring?: boolean
    /** A first item that clears the choice: "Same as When you write". */
    clear?: string | null
    /** A last item: "Off" for suggestions and the chat's opening. */
    off?: string | null
    isOff?: boolean
    add?: boolean
    only?: ((r: ModelRef) => boolean) | null
    testid?: string
  }>(),
  {
    placeholder: '',
    ring: false,
    clear: null,
    off: null,
    isOff: false,
    add: false,
    only: null,
    testid: undefined,
  },
)
const emit = defineEmits<{ pick: [r: ModelRef | null]; off: [] }>()
const ai = useAiStore()
const open = ref(false)
watch(open, (o) => o && ai.discover())
</script>

<template>
  <DropdownMenuRoot v-model:open="open">
    <DropdownMenuTrigger
      class="model-chip"
      :class="{ ring, quiet: !value || isOff, add }"
      :aria-label="label"
      :data-testid="testid"
      :data-model="value?.modelId"
    >
      <Plus v-if="add" :size="14" :stroke-width="1.8" aria-hidden="true" />
      <SourceIcon v-else-if="value && !isOff" :source="sourceOf(value)" :size="14" />
      <span class="name">{{ value && !isOff ? ai.nameOf(value) : placeholder }}</span>
      <ChevronDown v-if="!add" :size="14" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu chain-menu"
        align="end"
        :side-offset="6"
        :collision-padding="8"
      >
        <template v-if="clear">
          <DropdownMenuItem
            class="shiro-menu-item"
            :data-state="!value && !isOff ? 'checked' : undefined"
            data-testid="model-clear"
            @select="emit('pick', null)"
          >
            <span class="grow">{{ clear }}</span>
            <Check v-if="!value && !isOff" :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuItem>
          <DropdownMenuSeparator class="shiro-menu-sep" />
        </template>
        <ModelList
          :selected="isOff ? null : props.value"
          :only="only"
          @pick="(r) => emit('pick', r)"
        />
        <template v-if="off">
          <DropdownMenuSeparator class="shiro-menu-sep" />
          <DropdownMenuItem
            class="shiro-menu-item"
            :data-state="isOff ? 'checked' : undefined"
            data-testid="model-off"
            @select="emit('off')"
          >
            <span class="grow">{{ off }}</span>
            <Check v-if="isOff" :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style>
.chain-menu {
  width: min(340px, calc(100 * var(--vw) - 16px));
  max-height: min(480px, var(--reka-dropdown-menu-content-available-height, 480px));
  overflow: auto;
}
.chain-menu .grow {
  flex: 1;
}
</style>

<style scoped>
.model-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  height: 30px;
  padding: 0 8px 0 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet);
  box-shadow: inset 0 0 0 1px var(--line-control);
  color: var(--ink);
  font: var(--type-ui-meta);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
.model-chip:hover,
.model-chip[data-state='open'] {
  background: var(--hover);
}
.model-chip .name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.model-chip > svg:last-child {
  flex: none;
  color: var(--ink-faint);
}
/* "Same", "Off": grey words, no box until hover (pick 6A). */
.model-chip.quiet {
  background: transparent;
  box-shadow: none;
  color: var(--ink-muted);
  font-weight: 400;
}
.model-chip.quiet:hover,
.model-chip.quiet[data-state='open'] {
  background: var(--hover);
}
/* A row set apart: its own model, ringed in indigo. */
.model-chip.ring {
  box-shadow: inset 0 0 0 1.5px var(--label-indigo);
}
.model-chip.add {
  padding-left: 6px;
  background: transparent;
  box-shadow: none;
  color: var(--ai);
}
.model-chip.add:hover {
  background: var(--hover);
}
</style>
