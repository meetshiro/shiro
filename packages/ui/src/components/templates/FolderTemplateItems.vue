<script setup lang="ts">
import { DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTemplatesStore } from '../../stores/templates'

// A folder's New scenes here use… or, on a part, New chapters here use… (docs/templates/README.md,
// “Defaults” and “Chapter templates”): the book's own scene or chapter templates, the folder's own
// choice checked, and The book's default, which clears it so the folder above, then the book,
// decides. The deepest folder wins (core, `defaultSceneTemplate`, `defaultChapterTemplate`). The
// rows of a menu: the folder's menu in the outline puts them in a submenu, its page in a menu of
// their own.
const props = withDefaults(defineProps<{ folderId: string; kind?: 'scene' | 'chapter' }>(), {
  kind: 'scene',
})
const { t } = useI18n()
const templates = useTemplatesStore()
const current = computed(() => templates.folderTemplate(props.folderId, props.kind) ?? '')
const own = computed(() => (props.kind === 'scene' ? templates.ownScenes : templates.ownChapters))
function choose(id: unknown) {
  void templates.setFolder(props.folderId, props.kind, typeof id === 'string' && id ? id : null)
}
</script>

<template>
  <DropdownMenuRadioGroup :model-value="current" @update:model-value="choose">
    <DropdownMenuRadioItem
      value=""
      class="shiro-menu-item"
      :data-testid="
        kind === 'scene' ? 'folder-template-default' : 'folder-chapter-template-default'
      "
    >
      {{ t('templates.folderDefault.book') }}
    </DropdownMenuRadioItem>
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <DropdownMenuRadioItem
      v-for="x in own"
      :key="x.id"
      :value="x.id"
      class="shiro-menu-item"
      :data-template="x.id"
    >
      {{ x.name }}
    </DropdownMenuRadioItem>
  </DropdownMenuRadioGroup>
</template>
