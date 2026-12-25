<script setup lang="ts">
import { BookMarked, Copy, FileText, Folder } from 'lucide-vue-next'
import { DropdownMenuItem, DropdownMenuSeparator } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useItemDrops } from '../../composables/useItemDrops'
import { useNotebookName } from '../../composables/useNotebookName'
import { useWorld, type OutlineGroup } from '../../composables/useWorld'
import type { DragItem } from '../../drop/itemDrag'
import { customKindIcon, KIND_ICONS } from '../world/kindIcons'
import MenuSubRow from './MenuSubRow.vue'

// Move to the Notebook ›, in a scene's or chapter's menu and on the selection: what dragging it
// onto the Notebook's icon does, for the writer who would rather pick (docs/design, "Dragging into
// the Notebook"). The folders, then Copy instead › with the same folders, the item kept in Write.
const props = defineProps<{ item: () => DragItem | null }>()
const { t } = useI18n()
const w = useWorld()
const drops = useItemDrops()
const notebook = useNotebookName()

const groups = computed(() => w.outline.value.filter((g) => g.kind !== 'custom' || g.own))
const label = (g: OutlineGroup) => g.own ?? t(`world.kinds.${g.kind}`)
const icon = (g: OutlineGroup) =>
  g.custom ? customKindIcon(g.custom) : g.own ? Folder : KIND_ICONS[g.kind]

async function pick(dir: string, copy: boolean) {
  const item = props.item()
  if (!item) return
  const done = await drops.entryFromItem(item, dir, copy)
  if (done) drops.say(done)
}
</script>

<template>
  <MenuSubRow
    v-if="w.world.value"
    :icon="BookMarked"
    :label="t('drag.menu.move', { notebook })"
    testid="menu-to-notebook"
  >
    <DropdownMenuItem
      v-for="g in groups"
      :key="g.key"
      class="shiro-menu-item with-icon"
      data-testid="menu-to-notebook-folder"
      @select="pick(g.folder, false)"
    >
      <component :is="icon(g)" :size="16" :stroke-width="1.8" aria-hidden="true" />{{ label(g) }}
    </DropdownMenuItem>
    <DropdownMenuItem class="shiro-menu-item with-icon" @select="pick('', false)">
      <FileText :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('drag.folderMenu.page') }}
    </DropdownMenuItem>
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuSubRow :icon="Copy" :label="t('drag.menu.copy')" testid="menu-to-notebook-copy">
      <DropdownMenuItem
        v-for="g in groups"
        :key="g.key"
        class="shiro-menu-item with-icon"
        @select="pick(g.folder, true)"
      >
        <component :is="icon(g)" :size="16" :stroke-width="1.8" aria-hidden="true" />{{ label(g) }}
      </DropdownMenuItem>
      <DropdownMenuItem class="shiro-menu-item with-icon" @select="pick('', true)">
        <FileText :size="16" :stroke-width="1.8" aria-hidden="true" />{{
          t('drag.folderMenu.page')
        }}
      </DropdownMenuItem>
    </MenuSubRow>
  </MenuSubRow>
</template>
