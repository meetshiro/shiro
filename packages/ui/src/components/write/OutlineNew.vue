<script setup lang="ts">
import {
  bookPages,
  isMadePage,
  mainNew,
  placeNew,
  type AvailableTemplate,
  type BookPage,
  type ChapterTemplate,
  type ItemTemplate,
  type NewHere as PlaceHere,
  type PageKind,
  type PageSide,
} from '@shiro/core'
import {
  BookOpen,
  BookOpenText,
  FilePlus2,
  FileText,
  FolderPlus,
  Image,
  LayoutTemplate,
  Library,
  ScrollText,
} from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { askPage, useBookPages } from '../../composables/useBookPages'
import { useBookNames, useFiction } from '../../composables/useBookNames'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { askWriteNew, describePlace, newMenuAsk } from '../../composables/useWriteNew'
import { UPLOAD_ACCEPT, useWriteUpload } from '../../composables/useWriteUpload'
import type { DropScan } from '../../drop/scan'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import { aliasList, type NewGroup, type NewThing } from '../base/newThings'
import SplitNew, { type NewHere, type NewIds } from '../base/SplitNew.vue'

// Write's New, at the top of the chapter outline, made as World's is (SplitNew; internal
// docs/specs/2026-11-22-write-new.md). The main button makes at once what fits where the writer is: a
// scene after the one open, or at the end of the chapter whose page shows; a chapter in the part
// whose page shows; a blank page beside the page before or after the story in view. Each by the
// book's word (Settings › Book › Names). The arrow opens a search, Scene, Chapter and Part as rows
// that say where each goes, the chapter templates (the book's and the library's, as every template
// menu shows them), every page before and after the story (a page the book has, of which there is
// only one, is ticked and opens), and Browse all. Prologue, Epilogue, the title page and the cover
// are found by search. Each shows only where the writer's role lets them make it; with nothing,
// there is no New. The new scene's title, or the new part's name, is selected to be named.
const props = defineProps<{
  /** The scene the outline marks as current. */
  current?: string | null
  /** The chapter or part whose page shows. */
  chapter?: string | null
  /** The page before or after the story in view: a page's id, or `cover`. */
  pageOn?: string | null
}>()
const emit = defineEmits<{
  /** A scene where the writer is, or at the end of `into` (a chapter they may write in). */
  scene: [into?: string]
  chapter: [template?: AvailableTemplate<ChapterTemplate>]
  part: []
}>()
const { t, te } = useI18n()
/** A type's other names, from i18n; none when its language has none. */
const aka = (key: string) => (te(key) ? aliasList(t(key)) : [])
const names = useBookNames()
const fiction = useFiction()
/** A side's i18n key: before or after the story, or the main text in non-fiction. */
const bodySide = (side: PageSide) => (fiction.value ? side : (`${side}Text` as const))
const { rights } = useSceneMenu()
const templates = useTemplatesStore()
const workspace = useWorkspaceStore()
const pages = useBookPages()
const upload = useWriteUpload()

const IDS: NewIds = {
  bar: 'outline-new-bar',
  main: 'outline-new-main',
  more: 'outline-new',
  menu: 'outline-new-menu',
  search: 'outline-new-search',
  group: 'outline-new-pages',
  browse: 'outline-new-browse',
  files: 'outline-upload-files',
  folder: 'outline-upload-folder',
  filesInput: 'outline-upload-files-input',
  folderInput: 'outline-upload-folder-input',
}

/** Where the writer is, as core's `placeNew` reads it: a page before or after the story is not. */
const place = computed<PlaceHere>(() => {
  void workspace.version
  const v = workspace.vault
  const current = props.current && v && !v.isMatter(props.current) ? props.current : null
  return {
    scene: props.chapter ? null : current,
    folder: props.chapter ?? null,
    page: props.pageOn,
  }
})
const where = (what: 'scene' | 'chapter' | 'part') => {
  const v = workspace.vault
  return v ? describePlace(v, placeNew(v, what, place.value), t) : undefined
}
/**
 * A writer who may write in some chapters only makes scenes in one of them: the one they are in,
 * else the first they may write in. Undefined: where the writer is (they may write there).
 */
const sceneInto = computed<string | null | undefined>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || rights.value.book) return undefined
  const parent = placeNew(v, 'scene', place.value).parent
  if (parent && rights.value.folder(parent.path)) return undefined
  return v.outline().chapters.find((c) => rights.value.folder(c.path))?.id ?? null
})
const mayScene = computed(() => rights.value.any && sceneInto.value !== null)
const makeScene = () => emit('scene', sceneInto.value ?? undefined)

/** The side of the page in view. */
const pageSide = computed<PageSide | null>(() => {
  void workspace.version
  const v = workspace.vault
  const id = props.pageOn
  if (!v || !id || id === 'cover') return null
  const all = bookPages(v)
  return all.front.some((p) => p.node.id === id)
    ? 'front'
    : all.back.some((p) => p.node.id === id)
      ? 'back'
      : null
})

const here = computed<NewHere | null>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || !mayScene.value) return null
  let what = mainNew(v, place.value)
  if (what !== 'scene' && !rights.value.book) what = 'scene'
  if (what === 'page' && pageSide.value) {
    const side = pageSide.value
    return {
      label: t('write.new.main.page'),
      short: t('write.new.page'),
      where: t(`write.new.where.${bodySide(side)}`),
      testid: 'page',
      run: () => void pages.add('page', side),
    }
  }
  if (what === 'chapter') {
    const word = names.value.chapter
    return {
      label: t(`write.new.main.${word}`),
      short: t(`write.outlineNew.${word}`),
      where: where('chapter'),
      testid: 'chapter',
      run: () => emit('chapter'),
    }
  }
  const word = names.value.scene
  return {
    label: t(`write.new.main.${word}`),
    short: t(`write.outlineNew.${word}`),
    where: sceneInto.value ? undefined : where('scene'),
    testid: 'scene',
    run: makeScene,
  }
})

/** Scene, Chapter, Part: plain rows, each saying where it goes. */
const top = computed<NewThing[]>(() => {
  void workspace.version
  const rows: NewThing[] = []
  if (mayScene.value)
    rows.push({
      id: 'scene',
      label: t(`write.outlineNew.${names.value.scene}`),
      icon: FilePlus2,
      testid: 'outline-new-scene',
      hint: sceneInto.value ? undefined : where('scene'),
      aliases: aka('write.new.aliases.scene'),
      run: makeScene,
    })
  if (rights.value.book)
    rows.push(
      {
        id: 'chapter',
        label: t(`write.outlineNew.${names.value.chapter}`),
        icon: FolderPlus,
        testid: 'outline-new-chapter',
        hint: where('chapter'),
        aliases: aka('write.new.aliases.chapter'),
        run: () => emit('chapter'),
      },
      {
        id: 'part',
        label: t('write.outlineNew.part'),
        icon: Library,
        testid: 'outline-new-part',
        hint: where('part'),
        aliases: aka('write.new.aliases.part'),
        run: () => emit('part'),
      },
    )
  return rows
})

/** The part the writer is in, whose own default chapter template is the one marked. */
const partId = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return undefined
  const at = place.value.folder ?? place.value.scene
  if (!at) return undefined
  return v.isPart(v.node(at)) ? at : v.partOf(at)?.id
})
const templateGroup = computed<NewGroup | null>(() => {
  void workspace.version
  if (!rights.value.book) return null
  const groups = templates.chapterGroups(partId.value)
  const list = [...groups.book, ...groups.more]
  if (!list.length) return null
  const pick = (x: AvailableTemplate<ItemTemplate>) =>
    emit('chapter', x as AvailableTemplate<ChapterTemplate>)
  return {
    id: 'templates',
    label: t('write.new.templates'),
    icon: LayoutTemplate,
    testid: 'outline-new-chapter-template',
    aliases: aka('write.new.aliases.templates'),
    templates: { groups, pick },
    items: list.map((x) => ({
      id: `template-${x.id}`,
      label: x.name,
      icon: LayoutTemplate,
      testid: `outline-new-template-${x.id}`,
      ...(x.id === groups.defaultId ? { hint: t('write.new.default') } : {}),
      run: () => pick(x),
    })),
  }
})

/** Only one of these can be in a book: one it has is ticked, and opens (core `addPage`). */
const ONLY_ONE = (k: PageKind) => isMadePage(k) || k === 'dedication' || k === 'epigraph'
function pageGroup(side: PageSide): NewGroup {
  const have = pages.pages.value[side]
  return {
    id: side,
    label: t(`write.new.${bodySide(side)}`),
    icon: side === 'front' ? BookOpen : BookOpenText,
    aliases: aka(`write.new.aliases.${side}`),
    items: pages.kinds.value
      .filter((k) => k.side === side)
      .map((k) => {
        const page: BookPage | undefined =
          k.kind === 'page' || !ONLY_ONE(k.kind) ? undefined : have.find((p) => p.kind === k.kind)
        return {
          id: `page-${k.kind}`,
          label: k.kind === 'page' ? t('pages.blank') : k.label,
          icon: FileText,
          testid: `outline-new-page-${k.kind}`,
          aliases: aka(`write.new.aliases.${k.kind}`),
          ...(page ? { have: !page.off } : {}),
          ...(page?.off ? { hint: t('write.new.off') } : {}),
          run: () => void (page ? pages.openOrStart(page) : pages.add(k.kind, side)),
        }
      }),
  }
}

const groups = computed<NewGroup[]>(() => {
  void workspace.version
  if (!rights.value.book) return []
  return [
    ...(templateGroup.value ? [templateGroup.value] : []),
    pageGroup('front'),
    pageGroup('back'),
  ]
})

/** Found by search and in the gallery: the story's rows, Prologue, Epilogue, title page, cover. */
const storyGroup = computed<NewGroup>(() => {
  const more: NewThing[] = []
  if (rights.value.book)
    more.push(
      {
        id: 'prologue',
        label: t('write.new.prologue'),
        icon: ScrollText,
        testid: 'outline-new-prologue',
        hint: t('write.new.prologueHint'),
        aliases: aka('write.new.aliases.prologue'),
        run: () => askWriteNew('prologue'),
      },
      {
        id: 'epilogue',
        label: t('write.new.epilogue'),
        icon: ScrollText,
        testid: 'outline-new-epilogue',
        hint: t('write.new.epilogueHint'),
        aliases: aka('write.new.aliases.epilogue'),
        run: () => askWriteNew('epilogue'),
      },
    )
  more.push({
    id: 'title',
    label: t('continuous.titlePage'),
    icon: BookOpen,
    testid: 'outline-new-title',
    hint: t('write.new.opens'),
    have: true,
    run: () => askWriteNew('title'),
  })
  if (pages.cover.value)
    more.push({
      id: 'cover',
      label: t('pages.cover'),
      icon: Image,
      testid: 'outline-new-cover',
      hint: t('write.new.opens'),
      have: true,
      run: () => askPage('cover', 'leaf'),
    })
  return {
    id: 'story',
    label: t('write.new.story'),
    icon: FilePlus2,
    items: [...top.value, ...more],
  }
})
</script>

<template>
  <div v-if="mayScene" class="outline-new">
    <SplitNew
      :here="here"
      :top="top"
      :groups="groups"
      :search-groups="[storyGroup]"
      :ids="IDS"
      :open-ask="newMenuAsk"
      upload
      :accept="UPLOAD_ACCEPT"
      @upload="(scan: DropScan) => void upload.take(scan, { kind: 'here' }, place)"
    />
  </div>
</template>

<style scoped>
.outline-new {
  flex: none;
  margin: 0;
}
</style>
