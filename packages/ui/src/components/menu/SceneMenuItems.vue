<script setup lang="ts">
import { useMakeSkillStore } from '../../stores/makeSkill'
import { langOf } from '@shiro/core'
import { actionTitle } from '@shiro/ai'
import { shiroSees } from '@shiro/core'
import {
  BookCheck,
  BookX,
  Combine,
  FolderInput,
  FolderPlus,
  Lock,
  LockOpen,
  PanelRight,
  Pencil,
  Plus,
  Scissors,
  Share,
  Star,
  StarOff,
  Timer,
  Trash2,
} from 'lucide-vue-next'
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from 'reka-ui'
import AiMark from '../base/AiMark.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useActionsStore } from '../../stores/actions'
import { useAdaptStore } from '../../stores/adapt'
import { useAiStore } from '../../stores/ai'
import { useBoardStore } from '../../stores/board'
import { useBookmarksStore } from '../../stores/bookmarks'
import { useShareSceneStore } from '../../stores/shareScene'
import { useShiroStore } from '../../stores/shiro'
import { useSprintStore } from '../../stores/sprint'
import { useWorkspaceStore } from '../../stores/workspace'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import ShiroSeesItems from '../write/ShiroSeesItems.vue'
import MenuRow from './MenuRow.vue'
import MenuSubRow from './MenuSubRow.vue'
import NotebookMoveItems from './NotebookMoveItems.vue'
import OpenItems from './OpenItems.vue'

// A scene's menu (docs/design, "Menus"), the same from its ⋯ button and from a right-click, on the
// Board in every view and in the Write outline: the ways to open it, then what can be done to it,
// then Move to trash, set apart. `panel` adds Show in the panel where the Board has one; `here`
// marks the scene being written, which is never beside itself.
const props = defineProps<{ id: string; panel?: boolean; here?: boolean }>()
const emit = defineEmits<{ merged: [id: string] }>()
const { t, n, locale } = useI18n()
const m = useSceneMenu()
const workspace = useWorkspaceStore()
const boardStore = useBoardStore()
const bookmarks = useBookmarksStore()
const shiro = useShiroStore()
const sprint = useSprintStore()
const actions = useActionsStore()
const ai = useAiStore()
const adapt = useAdaptStore()
const shortcuts = useShortcutsStore()
const platform = usePlatform()

const makeSkill = useMakeSkillStore()
const shareScene = useShareSceneStore()
const node = computed(() => workspace.vault?.node(props.id))
const rights = m.rights
const starred = computed(() => bookmarks.has({ kind: 'doc', id: props.id }))
const locked = computed(() => shiro.locks.ids.includes(props.id))
const inBook = computed(() => {
  void workspace.version
  return m.inBook(props.id)
})
const analyze = computed(() => (ai.toolsOff ? [] : actions.on('analyze', 'analyze')))
const left = computed(() => m.sceneLeft(props.id))
/** Adapt to a script: a prose scene of a book that can be adapted. */
const mayAdapt = computed(
  () =>
    adapt.can &&
    rights.value.book &&
    node.value?.kind === 'scene' &&
    !['screenplay', 'stage-play'].includes(String(node.value.meta.format ?? '')),
)
/** A scene with words in it can teach a skill (docs/ai/skills.md). */
const mayMakeSkill = computed(
  () => !ai.toolsOff && node.value?.kind === 'scene' && (node.value?.words ?? 0) > 0,
)
const canSee = computed(() => !ai.toolsOff && !!node.value && rights.value.scene(node.value.path))
/** Split at the heading or scene break inside the text, named by its heading. */
const splitLabel = computed(() => {
  void workspace.version
  const at = m.splitOf(props.id)
  return !at ? '' : at.title ? t('board.splitAt', { title: at.title }) : t('board.splitAtBreak')
})
/** A shortcut's keys, as the menus show them beside a row. */
function keys(id: string) {
  return shortcuts.keys(id) ? shortcuts.show(id, platform.mac) : null
}
async function mergeNext() {
  const id = await m.mergeNext(props.id)
  if (id) emit('merged', id)
}
</script>

<template>
  <OpenItems :target="{ kind: 'doc', id }" :no-beside="here" />
  <MenuRow
    v-if="panel"
    :icon="PanelRight"
    :label="t('board.inPanel')"
    data-testid="card-in-panel"
    @select="boardStore.selected = id"
  />
  <DropdownMenuSeparator class="shiro-menu-sep" />
  <MenuRow
    v-if="m.mayRename(id)"
    :icon="Pencil"
    :label="t('itemMenu.rename')"
    data-testid="menu-rename"
    @select="m.askRename(id)"
  />
  <MenuRow
    :icon="starred ? StarOff : Star"
    :label="starred ? t('bookmarks.remove') : t('bookmarks.add')"
    @select="bookmarks.toggle({ kind: 'doc', id })"
  />
  <MenuRow
    v-if="shareScene.available && rights.book && node?.kind === 'scene'"
    :icon="Share"
    :label="t('shareScene.menu')"
    data-testid="menu-share-scene"
    @select="shareScene.open(id)"
  />
  <MenuRow
    v-if="rights.book"
    :icon="locked ? LockOpen : Lock"
    :label="locked ? t('shiro.lock.unlock') : t('shiro.lock.lock')"
    @select="shiro.lock(id, !locked)"
  />
  <MenuRow
    v-if="m.maySetInBook(id)"
    :icon="inBook ? BookX : BookCheck"
    :label="inBook ? t('scene.leaveOut') : t('scene.putBack')"
    data-testid="menu-in-book"
    @select="m.setInBook(id, !inBook)"
  />
  <MenuRow
    v-if="!sprint.run"
    :icon="Timer"
    :label="
      left
        ? t('sprint.onSceneLeft', { minutes: sprint.plan.minutes, n: n(left, 'count') })
        : t('sprint.onScene', { minutes: sprint.plan.minutes })
    "
    data-testid="card-sprint"
    @select="m.sprintOn(id)"
  />
  <!-- Shiro's rows together, under its name, each led by the ensō (docs/design, "AI actions"). -->
  <template v-if="(canSee && node) || analyze.length || (mayAdapt && node) || mayMakeSkill">
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <DropdownMenuLabel class="shiro-menu-label">{{ t('app.name') }}</DropdownMenuLabel>
    <ShiroSeesItems
      v-if="canSee && node"
      icon
      :model-value="shiroSees(node)"
      @update:model-value="(v) => workspace.setShiroSees(id, v)"
    />
    <MenuSubRow v-if="analyze.length" :icon="AiMark" :label="t('inline.analyze')">
      <DropdownMenuItem
        v-for="a in analyze"
        :key="a.key"
        class="shiro-menu-item"
        @select="actions.start(a, { scene: id }, 'scene')"
        >{{ actionTitle(a, langOf(locale)) }}</DropdownMenuItem
      >
    </MenuSubRow>
    <MenuRow
      v-if="mayMakeSkill && node"
      :icon="AiMark"
      :label="t('makeSkill.menu')"
      data-testid="menu-make-skill"
      @select="makeSkill.open({ kind: 'scene', id, title: node.title })"
    />
    <MenuRow
      v-if="mayAdapt && node"
      :icon="AiMark"
      :label="t('adapt.menu')"
      data-testid="menu-adapt"
      @select="adapt.asking = { kind: 'scene', id, title: node.title }"
    />
    <DropdownMenuSeparator class="shiro-menu-sep" />
  </template>
  <MenuSubRow v-if="rights.book" :icon="FolderPlus" :label="t('board.addTo')">
    <DropdownMenuItem
      v-for="c in m.manual.value"
      :key="c.id"
      class="shiro-menu-item"
      @select="m.toggleInCollection(c, [id])"
    >
      {{ c.ids.includes(id) ? t('board.removeFrom', { name: c.name }) : c.name }}
    </DropdownMenuItem>
    <DropdownMenuItem class="shiro-menu-item with-icon" @select="m.newCollection([id])">
      <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newCollection') }}
    </DropdownMenuItem>
  </MenuSubRow>
  <NotebookMoveItems
    v-if="m.mayTrash(id) && node?.kind === 'scene'"
    :item="() => (node ? { kind: 'scene', id, title: node.title } : null)"
  />
  <MenuRow
    v-if="m.mayNewChapterAfter(id)"
    :icon="FolderPlus"
    :label="t('itemMenu.newChapterAfter')"
    :hint="keys('new-chapter')"
    data-testid="menu-new-chapter-after"
    @select="m.newChapterAfter(id)"
  />
  <MenuRow
    v-if="m.mayStartChapter(id)"
    :icon="FolderInput"
    :label="t('itemMenu.startChapter')"
    data-testid="menu-start-chapter"
    @select="m.startChapterAt(id)"
  />
  <MenuRow
    v-if="splitLabel && m.maySplit(id)"
    :icon="Scissors"
    :label="splitLabel"
    data-testid="menu-split"
    @select="m.splitAtBreak(id)"
  />
  <MenuRow
    v-if="m.mayMergeNext(id)"
    :icon="Combine"
    :label="t('board.mergeNext')"
    @select="mergeNext"
  />
  <template v-if="m.mayTrash(id)">
    <DropdownMenuSeparator class="shiro-menu-sep" />
    <MenuRow
      :icon="Trash2"
      :label="t('board.trash')"
      danger
      data-testid="menu-trash"
      @select="m.trash([id])"
    />
  </template>
</template>
