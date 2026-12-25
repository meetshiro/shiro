<script setup lang="ts">
import type { BinderNode, ShiroSees } from '@shiro/core'
import {
  FolderInput,
  Link,
  Link2,
  Pencil,
  Pin,
  PinOff,
  Star,
  StarOff,
  Trash2,
  Unlink,
} from 'lucide-vue-next'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { useI18n } from 'vue-i18n'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'
import OpenItems from '../menu/OpenItems.vue'
import ShiroSeesItems from './ShiroSeesItems.vue'

// A note's (or a folder of notes') menu in the Notes panel, the same from its ⋯ button and from a
// right-click (docs/design, "Menus"). The panel does the work; the menu only says what was picked.
defineProps<{
  node: BinderNode
  label: string
  pinned: boolean
  /** Whether the note is linked to the scene shown, or null with no scene shown. */
  linked: boolean | null
  starred: boolean
  /** What Shiro sees of it, or null when Shiro is off. */
  sees: ShiroSees | null
  folders: { node: BinderNode; depth: number; label: string }[]
  open: () => unknown
}>()
const emit = defineEmits<{
  pin: []
  link: []
  links: []
  sees: [ShiroSees]
  star: []
  rename: []
  move: [BinderNode]
  trash: []
}>()
const { t } = useI18n()
</script>

<template>
  <template v-if="node.kind !== 'folder'">
    <OpenItems :target="{ kind: 'doc', id: node.id }" :open="open" />
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="pinned ? PinOff : Pin"
      :label="pinned ? t('notes.unpin') : t('notes.pin')"
      @select="emit('pin')"
    />
    <MenuRow
      v-if="linked !== null"
      :icon="linked ? Unlink : Link"
      :label="linked ? t('notes.unlinkScene') : t('notes.linkScene')"
      @select="emit('link')"
    />
    <MenuRow :icon="Link2" :label="t('notes.links')" @select="emit('links')" />
    <ShiroSeesItems
      v-if="sees"
      icon
      :model-value="sees"
      @update:model-value="(v) => emit('sees', v)"
    />
  </template>
  <MenuRow
    :icon="starred ? StarOff : Star"
    :label="starred ? t('bookmarks.remove') : t('bookmarks.add')"
    @select="emit('star')"
  />
  <MenuRow :icon="Pencil" :label="t('notes.rename')" @select="emit('rename')" />
  <MenuSubRow v-if="folders.length" :icon="FolderInput" :label="t('notes.moveTo')" side="left">
    <DropdownMenuItem
      v-for="f in folders"
      :key="f.node.id"
      class="shiro-menu-item"
      :style="{ paddingLeft: `${10 + f.depth * 12}px` }"
      @select="emit('move', f.node)"
      >{{ f.label }}</DropdownMenuItem
    >
  </MenuSubRow>
  <DropdownMenuSeparator class="shiro-menu-sep" />
  <MenuRow
    :icon="Trash2"
    :label="t('notes.trash')"
    danger
    data-testid="menu-trash"
    @select="emit('trash')"
  />
</template>
