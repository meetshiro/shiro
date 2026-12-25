<script setup lang="ts">
import { langOf } from '@shiro/core'
import { actionDescription, actionTitle, type Action } from '@shiro/ai'
import {
  BookOpen,
  ChevronDown,
  Copy,
  MoreHorizontal,
  Pencil,
  Plug,
  Trash2,
  User,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { useActionsStore } from '../../stores/actions'
import ActionDetails from './ActionDetails.vue'

// One action on the AI page (Actions folded into AI, 2026-11-12): its icon, name, where it comes
// from and what it does, the model it runs on (a slot: the page's model menu), the ⋯ to copy, edit
// or delete it, and its switch. The name unfolds its details under the row, as Actions did.
// Shiro's built-in actions (the chat, Translate, titles…) have no file: a `builtin` row shows their
// name and model, and a switch only for those that can be turned off.
const props = defineProps<{
  action?: Action
  builtin?: { key: string; title: string; description: string; on: boolean | null }
  open?: boolean
  icon: Component
  /** Its section, by name, for the details. */
  section: string
  /** Where it comes from, by name; empty for Shiro's own. */
  from: string
  own: boolean
  editable: boolean
}>()
const emit = defineEmits<{
  toggle: []
  switch: [on: boolean]
  copy: [a: Action]
  edit: [a: Action]
  remove: [a: Action]
}>()
const { t, locale } = useI18n()
const actions = useActionsStore()
const loc = computed(() => langOf(locale.value))
const title = computed(() =>
  props.action ? actionTitle(props.action, loc.value) : (props.builtin?.title ?? ''),
)
</script>

<template>
  <div v-if="builtin" class="item" :data-action="builtin.key" data-testid="action-row">
    <div class="row" :class="{ off: builtin.on === false }">
      <span class="opener static">
        <span class="tile"
          ><component :is="icon" :size="16" :stroke-width="1.8" aria-hidden="true"
        /></span>
        <span class="text">
          <span class="name">{{ title }}</span>
          <span class="desc">{{ builtin.description }}</span>
        </span>
      </span>
      <slot name="model" />
      <span class="more-gap" aria-hidden="true" />
      <button
        v-if="builtin.on !== null"
        type="button"
        role="switch"
        class="switch"
        :aria-checked="builtin.on"
        :aria-label="t('settings.actions.on', { title })"
        @click="emit('switch', !builtin.on)"
      />
      <span v-else class="switch-gap" aria-hidden="true" />
    </div>
  </div>
  <div
    v-else-if="action"
    class="item"
    :class="{ open }"
    :data-action="action.key"
    data-testid="action-row"
  >
    <div class="row" :class="{ off: !actions.enabled(action) }">
      <button
        type="button"
        class="opener"
        :aria-expanded="open"
        :aria-label="t('settings.actions.drawer.details', { title })"
        @click="emit('toggle')"
      >
        <span class="tile"
          ><component :is="icon" :size="16" :stroke-width="1.8" aria-hidden="true"
        /></span>
        <span class="text">
          <span class="name"
            >{{ title }}
            <span v-if="from" class="from">
              <component
                :is="action.plugin === 'library' ? User : own ? BookOpen : Plug"
                :size="14"
                :stroke-width="1.8"
                aria-hidden="true"
              />{{ from }}
            </span>
          </span>
          <span class="desc">{{ actionDescription(action, loc) }}</span>
        </span>
        <ChevronDown class="chev" :size="16" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <slot name="model" />
      <DropdownMenuRoot>
        <DropdownMenuTrigger class="more" :aria-label="t('settings.actions.rowMenu', { title })">
          <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
            <DropdownMenuItem class="shiro-menu-item" @select="emit('copy', action)">
              <Copy :size="16" :stroke-width="1.8" aria-hidden="true" />
              {{ t('settings.actions.copy') }}
            </DropdownMenuItem>
            <template v-if="editable">
              <DropdownMenuItem class="shiro-menu-item" @select="emit('edit', action)">
                <Pencil :size="16" :stroke-width="1.8" aria-hidden="true" />
                {{ t('settings.actions.edit') }}
              </DropdownMenuItem>
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuItem class="shiro-menu-item danger" @select="emit('remove', action)">
                <Trash2 :size="16" :stroke-width="1.8" aria-hidden="true" />
                {{ t('settings.actions.delete') }}
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <button
        type="button"
        role="switch"
        class="switch"
        :aria-checked="actions.enabled(action)"
        :aria-label="t('settings.actions.on', { title })"
        @click="actions.setEnabled(action.key, !actions.enabled(action))"
      />
    </div>
    <ActionDetails
      v-if="open"
      :action="action"
      :section="section"
      :icon="icon"
      :from="from"
      :editable="editable"
      @copy="emit('copy', $event)"
      @edit="emit('edit', $event)"
      @remove="emit('remove', $event)"
    />
  </div>
</template>

<style scoped>
/* A row, and under it its details when opened: the two share one fill. */
.item {
  margin: 0 -8px;
  border-radius: var(--radius-md);
}
.item.open {
  background: var(--sheet-sunken);
}
.row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 8px 0 0;
  border-radius: var(--radius-md);
}
.item:not(.open) .row:hover {
  background: var(--hover);
}
.opener .chev {
  flex: none;
  color: var(--ink-faint);
  opacity: 0;
  transition: transform 120ms var(--ease);
}
.row:hover .chev,
.opener:focus-visible .chev,
.item.open .chev {
  opacity: 1;
}
.item.open .chev {
  transform: rotate(180deg);
}
.opener {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink);
  text-align: left;
}
.opener:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
.text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.name {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  font: var(--type-ui-body-strong);
}
.from {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.from svg {
  align-self: center;
}
.desc {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.row.off :is(.tile, .name, .desc) {
  opacity: 0.5;
}
/* An action with a model of its own: a chip in the AI's colour. */
.row .pin {
  flex: none;
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  height: 24px;
  margin: 0;
  padding: 0 10px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  color: var(--ai);
  font: var(--type-ui-caption);
}
/* A built-in action has no ⋯ and maybe no switch: the gap keeps its model in line with the rest. */
.more-gap {
  flex: none;
  width: 28px;
}
.switch-gap {
  flex: none;
  width: 38px;
}
.opener.static {
  cursor: default;
}
.more {
  flex: none;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  color: var(--ink-muted);
  opacity: 0;
}
.row:hover .more,
.item.open .more,
.more:focus-visible,
.more[data-state='open'] {
  opacity: 1;
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
@media (hover: none) {
  .more {
    opacity: 1;
  }
}
</style>
