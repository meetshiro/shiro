<script setup lang="ts">
import AiMark from '../base/AiMark.vue'
import type { AvailableTemplate, ChapterTemplate } from '@shiro/core'
import {
  BookOpenText,
  FileStack,
  FolderPlus,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-vue-next'
import { DropdownMenuSeparator } from 'reka-ui'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useFiction } from '../../composables/useBookNames'
import { useBookPages } from '../../composables/useBookPages'
import { useDeskTabs, type TabTarget } from '../../composables/useDeskTabs'
import { useNewChapter } from '../../composables/useNewChapter'
import { useNewScene } from '../../composables/useNewScene'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useAdaptStore } from '../../stores/adapt'
import { useAiStore } from '../../stores/ai'
import { useMakeSkillStore } from '../../stores/makeSkill'
import { useWorkspaceStore } from '../../stores/workspace'
import { useTemplatesStore } from '../../stores/templates'
import FolderTemplateItems from '../templates/FolderTemplateItems.vue'
import TemplateMenuItems from '../templates/TemplateMenuItems.vue'
import MenuRow from './MenuRow.vue'
import MenuSubRow from './MenuSubRow.vue'
import NotebookMoveItems from './NotebookMoveItems.vue'
import OpenItems from './OpenItems.vue'

// A chapter's or part's menu, from a right-click on its name in the Write outline: its page
// (ChapterPage.vue), here or in a new tab (the scenes before the first chapter, which have no page:
// their first scene), then a new scene at its end (for a part, a new chapter with its first scene,
// or from a chapter template), what new scenes and, in a part, new chapters there use, its name,
// and for a chapter Save as template; last, the chapter or part to the trash with what it holds.
const props = defineProps<{
  id: string
  /** Where the name can be typed in place (a Board column's heading), Rename does that instead of the dialog. */
  renameInPlace?: (id: string) => void
}>()
const { t } = useI18n()
const m = useSceneMenu()
const workspace = useWorkspaceStore()
const desk = useDeskTabs()
const adapt = useAdaptStore()
const ai = useAiStore()
const makeSkill = useMakeSkillStore()
/** A chapter with words in it can teach a skill (docs/ai/skills.md). */
const mayMakeSkill = () => {
  void workspace.version
  const v = workspace.vault
  const n = v?.node(props.id)
  return !ai.toolsOff && !!n && n.kind === 'folder' && n.id !== v!.manuscript.id
}
function askMakeSkill() {
  const n = workspace.vault?.node(props.id)
  if (n) makeSkill.open({ kind: 'chapter', id: props.id, title: n.title })
}
/** The folder's or the book's default scene template, as everywhere a scene is made by hand. */
const { newScene: makeScene } = useNewScene()
/** Adapt a chapter to a script, through a step outline (docs/script, "Adapt"). */
const mayAdapt = () => {
  void workspace.version
  const v = workspace.vault
  const n = v?.node(props.id)
  return (
    adapt.can &&
    m.rights.value.book &&
    !!n &&
    n.kind === 'folder' &&
    n.id !== v!.manuscript.id &&
    !v!.isPart(n)
  )
}
const bookPages = useBookPages()
const fiction = useFiction()
/** A chapter of the writer's that is no story (Annexes) can go with the pages after it. */
const mayGoBack = () => {
  void workspace.version
  const v = workspace.vault
  const n = v?.node(props.id)
  return (
    m.rights.value.book && !!n && n.kind === 'folder' && v!.parentOf(n.id)?.id === v!.manuscript.id
  )
}
function askAdapt() {
  const n = workspace.vault?.node(props.id)
  if (n) adapt.asking = { kind: 'chapter', id: n.id, title: n.title }
}
const first = () => {
  void workspace.version
  const v = workspace.vault
  const folder = v?.node(props.id)
  return folder?.kind === 'folder' ? (v?.scenes(folder)[0]?.id ?? null) : null
}
/** What Open opens: the chapter's page, or for the loose scenes their first one. */
const target = (): TabTarget | null => {
  void workspace.version
  const v = workspace.vault
  if (v && props.id !== v.manuscript.id && v.node(props.id)?.kind === 'folder')
    return { kind: 'text', scope: `chapter:${props.id}` }
  const id = first()
  return id ? { kind: 'doc', id } : null
}
const mayAdd = () => m.rights.value.folder(workspace.vault?.node(props.id)?.path ?? '')
/** The chapter as Move to the Notebook takes it. */
const chapterItem = () => {
  const v = workspace.vault
  const n = v?.node(props.id)
  return v && n
    ? { kind: 'chapter' as const, id: n.id, title: n.title, scenes: v.scenes(n).length }
    : null
}
const isPart = () => {
  void workspace.version
  const v = workspace.vault
  return !!v?.isPart(v.node(props.id))
}

/**
 * New scenes here use… (docs/templates/README.md, “Defaults”): on a chapter or a part, while the
 * book has scene templates of its own to choose from.
 */
const templates = useTemplatesStore()
const mayChooseTemplate = () => {
  void workspace.version
  const v = workspace.vault
  const n = v?.node(props.id)
  return (
    mayAdd() &&
    !!n &&
    n.kind === 'folder' &&
    n.id !== v!.manuscript.id &&
    templates.ownScenes.length > 0
  )
}

/** New chapters here use… on a part, while the book has chapter templates of its own. */
const mayChooseChapter = () => mayAdd() && isPart() && templates.ownChapters.length > 0
/** New chapter from a template, in the part: its own default first, then the book's. */
const chapterGroups = computed(() => {
  void workspace.version
  return templates.chapterGroups(props.id)
})
const hasChapterTemplates = () =>
  chapterGroups.value.book.length + chapterGroups.value.more.length > 0

/**
 * A new chapter at the part's end, from the template picked, else the part's or the book's default
 * (useNewChapter), with its first scene's title selected to be named.
 */
const { newChapter: makeChapter } = useNewChapter()
async function newChapter(template?: AvailableTemplate<ChapterTemplate>) {
  const made = await makeChapter(props.id, { template: template ?? null })
  const node = made?.scenes[0]
  if (!node) return
  await desk.open(`${node.id}`, { newTab: desk.tabs.value.length > 0 })
  m.askRename(node.id)
}

/** Save as template, on a chapter: the dialog stays once the menu closes (SceneMenuHost). */
const mayKeep = () => {
  void workspace.version
  const v = workspace.vault
  const n = v?.node(props.id)
  return mayAdd() && !!n && n.kind === 'folder' && n.id !== v!.manuscript.id && !v!.isPart(n)
}

async function newScene() {
  const v = workspace.vault
  if (!v) return
  const node = await makeScene(props.id)
  if (!node) return
  workspace.touch()
  await desk.open(`${node.id}`, { newTab: desk.tabs.value.length > 0 })
  // A scene Shiro numbered is written first; one to be named is named first
  // (docs/specs/2026-11-22-scene-names.md).
  const naming = v.sceneNaming(node)
  if (!naming || naming === 'title') m.askRename(node.id)
}
</script>

<template>
  <OpenItems v-if="target()" :target="target()!" no-beside />
  <template v-if="mayAdd() || m.rights.value.book">
    <DropdownMenuSeparator v-if="target()" class="shiro-menu-sep" />
    <!-- The Board puts its own New rows here, which make the card in place. -->
    <slot v-if="$slots.new" name="new" />
    <template v-else>
      <MenuRow
        v-if="mayAdd() && isPart()"
        :icon="Plus"
        :label="t('itemMenu.newChapterHere')"
        data-testid="menu-new-chapter"
        @select="newChapter()"
      />
      <MenuSubRow
        v-if="mayAdd() && isPart() && hasChapterTemplates()"
        :icon="FolderPlus"
        :label="t('templates.chapter.newChapter')"
        testid="menu-new-chapter-template"
      >
        <TemplateMenuItems :groups="chapterGroups" @pick="(x) => newChapter(x)" />
      </MenuSubRow>
      <MenuRow
        v-else-if="mayAdd()"
        :icon="Plus"
        :label="t('itemMenu.newSceneHere')"
        data-testid="menu-new-scene"
        @select="newScene"
      />
    </template>
    <MenuSubRow
      v-if="mayChooseTemplate()"
      :icon="LayoutTemplate"
      :label="t('templates.folderDefault.menu')"
      testid="menu-folder-template"
    >
      <FolderTemplateItems :folder-id="id" />
    </MenuSubRow>
    <MenuSubRow
      v-if="mayChooseChapter()"
      :icon="LayoutTemplate"
      :label="t('templates.chapter.folderDefault.menu')"
      testid="menu-folder-chapter-template"
    >
      <FolderTemplateItems :folder-id="id" kind="chapter" />
    </MenuSubRow>
    <MenuRow
      v-if="m.rights.value.book"
      :icon="Pencil"
      :label="t('itemMenu.rename')"
      data-testid="menu-rename"
      @select="renameInPlace ? renameInPlace(id) : m.askRename(id)"
    />
    <MenuRow
      v-if="mayKeep()"
      :icon="FileStack"
      :label="t('templates.saveAs')"
      data-testid="menu-save-template"
      @select="templates.savingChapter = id"
    />
    <NotebookMoveItems v-if="m.rights.value.book && !isPart()" :item="chapterItem" />
    <MenuRow
      v-if="mayGoBack()"
      :icon="BookOpenText"
      :label="t(fiction ? 'pages.toBack' : 'pages.toBackText')"
      data-testid="menu-to-back-matter"
      @select="bookPages.toBack(id)"
    />
    <MenuRow
      v-if="mayMakeSkill()"
      :icon="AiMark"
      :label="t('makeSkill.menu')"
      data-testid="menu-make-skill"
      @select="askMakeSkill"
    />
    <MenuRow
      v-if="mayAdapt()"
      :icon="AiMark"
      :label="t('adapt.menu')"
      data-testid="menu-adapt"
      @select="askAdapt"
    />
    <template v-if="m.mayTrashChapter(id)">
      <DropdownMenuSeparator class="shiro-menu-sep" />
      <MenuRow
        :icon="Trash2"
        :label="isPart() ? t('itemMenu.trashPart') : t('itemMenu.trashChapter')"
        danger
        data-testid="menu-trash-chapter"
        @select="m.trashChapter(id)"
      />
    </template>
  </template>
</template>
