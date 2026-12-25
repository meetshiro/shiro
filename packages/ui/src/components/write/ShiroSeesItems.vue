<script setup lang="ts">
import { SHIRO_SEES, type ShiroSees } from '@shiro/core'
import { Eye } from 'lucide-vue-next'
import {
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
} from 'reka-ui'
import SubmenuTrigger from '../menu/SubmenuTrigger.vue'
import { useI18n } from 'vue-i18n'

// What Shiro sees of a scene or note: always, when needed, never. A submenu inside any dropdown
// menu (Write's scene menu, a Board card, a note in the list). A World entry's page passes its own
// choices (always, mentioned, never; shown as always, when needed, never) and where their words are.
withDefaults(
  defineProps<{
    modelValue: string
    /** In a menu whose rows have icons. */
    icon?: boolean
    choices?: readonly string[]
    /** Where the label and each choice's words are: `sees` for a scene, `world.include` for an entry. */
    keys?: string
  }>(),
  { choices: () => SHIRO_SEES, keys: 'sees' },
)
const emit = defineEmits<{ 'update:modelValue': [ShiroSees] }>()
const { t } = useI18n()
</script>

<template>
  <DropdownMenuSub>
    <SubmenuTrigger class="shiro-menu-item" :class="{ 'with-icon': icon }" data-testid="shiro-sees">
      <Eye v-if="icon" :size="16" :stroke-width="1.8" aria-hidden="true" />
      {{ t(`${keys}.label`) }}
      <span class="current">{{ t(`${keys}.${modelValue}`) }}</span>
    </SubmenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuSubContent class="shiro-menu" :side-offset="4">
        <DropdownMenuRadioGroup
          :model-value="modelValue"
          @update:model-value="(v) => emit('update:modelValue', v as ShiroSees)"
        >
          <DropdownMenuRadioItem
            v-for="s in choices"
            :key="s"
            class="shiro-menu-item"
            :value="s"
            :data-sees="s"
            >{{ t(`${keys}.${s}`) }}</DropdownMenuRadioItem
          >
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuPortal>
  </DropdownMenuSub>
</template>

<style scoped>
.current {
  margin-left: auto;
  padding-left: 12px;
  font: var(--type-ui-body);
  color: var(--ink-faint);
}
</style>
