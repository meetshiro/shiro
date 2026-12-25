<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import { useAiStore } from '../../stores/ai'
import { useMakeSkillStore } from '../../stores/makeSkill'
import type { WorldSort } from '@shiro/core'
import {
  ArrowDownUp,
  CornerUpRight,
  FilePlus,
  FolderOpen,
  FolderPlus,
  Pencil,
  Sparkles,
  Trash2,
} from 'lucide-vue-next'
import {
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from 'reka-ui'
import { computed, inject } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlatform } from '../../platform'
import { useWorld } from '../../composables/useWorld'
import { useWorkspaceStore } from '../../stores/workspace'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'
import OpenItems from '../menu/OpenItems.vue'
import { OUTLINE } from './outline'

// A folder's menu in the World's outline, the same from its ⋯ button and a right-click (picks 3A,
// 6A): what to make in it, how it sorts and Show in Finder, then moving, renaming and deleting it.
// The kinds' own folders stay at the root with their names: those rows are left out. A top folder
// opens as a page first.
const props = defineProps<{ dir: string; name: string; page?: string }>()
const { t } = useI18n()
/** Where the file is shown: the Finder on a Mac, the system's file manager elsewhere. */
const finder = usePlatform().mac
const o = inject(OUTLINE)!
const w = useWorld()
const ai = useAiStore()
const makeSkill = useMakeSkillStore()
const workspace = useWorkspaceStore()

const fixed = computed(() => !!w.world.value?.isKindFolder(props.dir))
const fixedKind = computed(() => t(`world.kind.${w.kindAt(props.dir)}`).toLocaleLowerCase())
const order = computed(() => {
  void workspace.worldVersion
  return w.world.value?.orderOf(props.dir) ?? {}
})
const sort = computed<WorldSort>(() => order.value.sort ?? 'name')
const BASIC: WorldSort[] = ['own', 'name', 'edited', 'made']
const BOOK: WorldSort[] = ['story', 'named']
const setSort = (v: WorldSort) => void w.setSort(props.dir, { sort: v })
</script>

<template>
  <template v-if="page">
    <OpenItems :target="{ kind: 'folder', id: page }" :open="() => w.openFolder(page!)" />
    <DropdownMenuSeparator class="shiro-menu-sep" />
  </template>
  <MenuRow
    :icon="FilePlus"
    :label="t('world.folderMenu.newPage', { name })"
    data-testid="folder-new-page"
    @select="o.newEntryIn(dir)"
  />
  <MenuRow
    :icon="FolderPlus"
    :label="t('world.folderMenu.newFolder', { name })"
    data-testid="folder-new-folder"
    @select="o.newFolderIn(dir)"
  />
  <DropdownMenuSeparator class="shiro-menu-sep" />
  <MenuSubRow :icon="ArrowDownUp" :label="t('world.sort.title')" testid="folder-sort">
    <DropdownMenuRadioGroup
      :model-value="sort"
      @update:model-value="(v) => setSort(v as WorldSort)"
    >
      <DropdownMenuRadioItem
        v-for="s in BASIC"
        :key="s"
        :value="s"
        class="shiro-menu-item"
        :data-testid="`sort-${s}`"
        >{{ t(`world.sort.${s}`) }}</DropdownMenuRadioItem
      >
      <DropdownMenuSeparator class="shiro-menu-sep" />
      <DropdownMenuRadioItem
        v-for="s in BOOK"
        :key="s"
        :value="s"
        class="shiro-menu-item with-icon"
        :data-testid="`sort-${s}`"
        ><Sparkles :size="16" :stroke-width="1.8" aria-hidden="true" />{{
          t(`world.sort.${s}`)
        }}</DropdownMenuRadioItem
      >
    </DropdownMenuRadioGroup>
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <DropdownMenuCheckboxItem
      class="shiro-menu-item"
      :model-value="!!order.reverse"
      :disabled="sort === 'own'"
      @update:model-value="(v) => w.setSort(dir, { reverse: v || undefined })"
      >{{ t('world.sort.reverse') }}</DropdownMenuCheckboxItem
    >
    <DropdownMenuCheckboxItem
      class="shiro-menu-item"
      :model-value="order.foldersFirst !== false"
      :disabled="sort === 'own'"
      @update:model-value="(v) => w.setSort(dir, { foldersFirst: v ? undefined : false })"
      >{{ t('world.sort.foldersFirst') }}</DropdownMenuCheckboxItem
    >
  </MenuSubRow>
  <MenuRow
    v-if="!ai.toolsOff"
    :icon="AiMark"
    :label="t('makeSkill.menu')"
    data-testid="folder-make-skill"
    @select="makeSkill.open({ kind: 'folder', dir, title: name })"
  />
  <MenuRow
    v-if="o.canReveal"
    :icon="FolderOpen"
    :label="t(finder ? 'world.reveal' : 'world.revealFolder')"
    @select="o.revealFolder(dir)"
  />
  <DropdownMenuSeparator class="shiro-menu-sep" />
  <MenuRow
    :icon="CornerUpRight"
    :label="t('world.moveTo')"
    :hint="fixed ? null : o.keyHint('⇧P')"
    :disabled="fixed"
    data-testid="folder-move"
    @select="o.moveFolder(dir)"
  />
  <MenuRow
    :icon="Pencil"
    :label="t('itemMenu.rename')"
    :disabled="fixed"
    data-testid="folder-rename"
    @select="o.renameFolder(dir)"
  />
  <MenuRow
    :icon="Trash2"
    :label="t('world.folderMenu.delete')"
    :danger="!fixed"
    :disabled="fixed"
    data-testid="folder-delete"
    @select="o.deleteFolder(dir)"
  />
  <p v-if="fixed" class="fixed-note">{{ t('world.folderMenu.fixed', { kind: fixedKind }) }}</p>
</template>

<style scoped>
.fixed-note {
  max-width: 240px;
  margin: 4px 10px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
