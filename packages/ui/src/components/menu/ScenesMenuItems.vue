<script setup lang="ts">
import { langOf } from '@shiro/core'
import { actionTitle } from '@shiro/ai'
import { Combine, FolderPlus, Plus, Star, StarOff, Trash2, X } from 'lucide-vue-next'
import AiMark from '../base/AiMark.vue'
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useActionsStore } from '../../stores/actions'
import { useAiStore } from '../../stores/ai'
import { useBookmarksStore } from '../../stores/bookmarks'
import MenuRow from './MenuRow.vue'
import MenuSubRow from './MenuSubRow.vue'

// The menu of several scenes chosen together on the Board, from a right-click on one of them: only
// what makes sense for many, and Move to trash counts them.
const props = defineProps<{ ids: string[] }>()
const emit = defineEmits<{ done: []; merged: [id: string] }>()
const { t, n, locale } = useI18n()
const m = useSceneMenu()
const bookmarks = useBookmarksStore()
const actions = useActionsStore()
const ai = useAiStore()

const rights = m.rights
const analyze = computed(() =>
  ai.toolsOff
    ? []
    : actions.on('analyze', 'analyze').filter((a) => a.input.scopes.includes('scene')),
)
const starred = computed(() => props.ids.every((id) => bookmarks.has({ kind: 'doc', id })))
const trashable = computed(() => props.ids.filter(m.mayTrash))
const inAll = (c: { ids: string[] }) => props.ids.every((id) => c.ids.includes(id))
function analyzeAll(a: (typeof analyze.value)[number]) {
  void actions.start(a, { scene: props.ids[0] }, 'scene', [...props.ids])
  emit('done')
}
async function merge() {
  const id = await m.merge([...props.ids])
  if (id) emit('merged', id)
}
async function trash() {
  await m.trash([...trashable.value])
  emit('done')
}
</script>

<template>
  <DropdownMenuLabel class="shiro-menu-label">{{
    t('itemMenu.scenes', { n: n(ids.length, 'count') }, ids.length)
  }}</DropdownMenuLabel>
  <MenuSubRow v-if="analyze.length" :icon="AiMark" :label="t('inline.analyze')">
    <DropdownMenuItem
      v-for="a in analyze"
      :key="a.key"
      class="shiro-menu-item"
      @select="analyzeAll(a)"
      >{{ actionTitle(a, langOf(locale)) }}</DropdownMenuItem
    >
  </MenuSubRow>
  <MenuSubRow v-if="rights.book" :icon="FolderPlus" :label="t('board.addTo')">
    <DropdownMenuItem
      v-for="c in m.manual.value"
      :key="c.id"
      class="shiro-menu-item"
      @select="m.toggleInCollection(c, ids)"
    >
      {{ inAll(c) ? t('board.removeFrom', { name: c.name }) : c.name }}
    </DropdownMenuItem>
    <DropdownMenuItem class="shiro-menu-item with-icon" @select="m.newCollection([...ids])">
      <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newCollection') }}
    </DropdownMenuItem>
  </MenuSubRow>
  <MenuRow
    :icon="starred ? StarOff : Star"
    :label="starred ? t('bookmarks.remove') : t('bookmarks.add')"
    @select="m.toggleBookmarks(ids)"
  />
  <MenuRow v-if="m.mayMerge(ids)" :icon="Combine" :label="t('board.merge')" @select="merge" />
  <MenuRow :icon="X" :label="t('board.clearChosen')" @select="emit('done')" />
  <template v-if="trashable.length">
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="Trash2"
      :label="t('itemMenu.trashScenes', { n: n(trashable.length, 'count') }, trashable.length)"
      danger
      data-testid="menu-trash"
      @select="trash"
    />
  </template>
</template>
