<script setup lang="ts">
import { ChevronDown, Plus } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import type { AvailableTemplate, ItemTemplate, TemplateGroups } from '@shiro/core'
import { useId, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import MenuSubRow from '../menu/MenuSubRow.vue'
import TemplateMenuItems from '../templates/TemplateMenuItems.vue'

/** One thing New can make. A `null` in the list draws a separator. */
export interface NewItem {
  id: string
  label: string
  icon?: Component
  /** A second line under the label, for what it takes or does ("Word, Scrivener, Markdown"). */
  hint?: string
  /** Its shortcut, as shown at the end of the row ("⌘ N"). */
  keys?: string
  testid?: string
  /** A label above the item, opening a group of its own ("Create with Shiro"). */
  group?: string
  /**
   * A row that opens templates in a submenu, in their two groups (New note from a template):
   * `run` is not called, `pick` is with the template chosen.
   */
  templates?: {
    groups: TemplateGroups<ItemTemplate>
    pick: (t: AvailableTemplate<ItemTemplate>) => void
  }
  /** A row that opens a submenu of plain choices, each in its group (New › Book page). */
  sub?: { id: string; label: string; group?: string; testid?: string; run: () => void }[]
  run: () => void
}

// The one New button: "+ New ⌄", the primary button, opening a menu of what can be made here, each
// with its icon. Home, World and Research use it, so it looks and behaves the same wherever there is
// more than one thing to make. Where there is only one, use a plain primary button instead.
defineOptions({ inheritAttrs: false })
withDefaults(
  defineProps<{
    items: (NewItem | null)[]
    label?: string
    quiet?: boolean
    /** The menu leaves the focus where the chosen item put it, not on the button. */
    keepFocus?: boolean
    /** Where the menu lines up with the button: 'end' in a header, 'start' at the top of a list. */
    align?: 'start' | 'end'
    /** As wide as its column, at the top of a side list (World and Research). */
    block?: boolean
  }>(),
  { label: undefined, quiet: false, keepFocus: false, align: 'end', block: false },
)
const { t } = useI18n()
// The hint is the item's description, not part of its name.
const uid = useId()
</script>

<template>
  <DropdownMenuRoot>
    <DropdownMenuTrigger
      v-bind="$attrs"
      class="shiro-button"
      :class="[quiet ? 'quiet' : 'primary', { block }]"
    >
      <Plus :size="16" :stroke-width="1.8" aria-hidden="true" /><span class="new-label">{{
        label ?? t('home.new')
      }}</span>
      <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        class="shiro-menu"
        :align="align"
        :side-offset="6"
        @close-auto-focus="(e: Event) => keepFocus && e.preventDefault()"
      >
        <template v-for="(item, i) in items" :key="item?.id ?? `sep-${i}`">
          <DropdownMenuSeparator v-if="!item" class="shiro-menu-sep" />
          <DropdownMenuLabel v-else-if="item.group" class="shiro-menu-label">{{
            item.group
          }}</DropdownMenuLabel>
          <MenuSubRow
            v-if="item?.templates"
            :icon="item.icon ?? Plus"
            :label="item.label"
            :testid="item.testid"
          >
            <TemplateMenuItems :groups="item.templates.groups" @pick="item.templates.pick" />
          </MenuSubRow>
          <MenuSubRow
            v-else-if="item?.sub"
            :icon="item.icon ?? Plus"
            :label="item.label"
            :testid="item.testid"
          >
            <template v-for="(x, j) in item.sub" :key="x.id">
              <DropdownMenuLabel
                v-if="x.group && x.group !== item.sub[j - 1]?.group"
                class="shiro-menu-label"
                >{{ x.group }}</DropdownMenuLabel
              >
              <DropdownMenuItem class="shiro-menu-item" :data-testid="x.testid" @select="x.run">{{
                x.label
              }}</DropdownMenuItem>
            </template>
          </MenuSubRow>
          <DropdownMenuItem
            v-else-if="item"
            class="shiro-menu-item with-icon"
            :class="{ 'with-hint': item.hint }"
            :aria-describedby="item.hint ? `${uid}-${item.id}` : undefined"
            :data-testid="item.testid"
            @select="item.run"
          >
            <component
              :is="item.icon ?? Plus"
              :size="16"
              :stroke-width="1.8"
              aria-hidden="true"
            /><span class="new-text"
              >{{ item.label
              }}<span
                v-if="item.hint"
                :id="`${uid}-${item.id}`"
                class="new-hint"
                aria-hidden="true"
                >{{ item.hint }}</span
              ></span
            ><kbd v-if="item.keys" class="shiro-menu-hint">{{ item.keys }}</kbd>
          </DropdownMenuItem>
        </template>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.new-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}
.new-hint {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
/* Two lines: the icon stays level with the label, not the middle of the row. */
.with-hint {
  align-items: flex-start;
  padding-block: 6px;
}
.with-hint > svg {
  margin-top: 2px;
}
kbd.shiro-menu-hint {
  font-family: inherit;
}
.block {
  width: 100%;
}
.block .new-label {
  flex: 1;
  text-align: left;
}
</style>
