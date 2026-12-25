<script setup lang="ts">
import {
  allNotes,
  linkNote,
  noteFolders,
  noteLinks,
  shiroSees,
  bookVariables,
  noteTemplateMeta,
  noteFromTemplate,
  type BinderNode,
  type AvailableTemplate,
  type ItemTemplate,
  type TextTemplate,
  type Bookmark,
  type BookmarkItem,
  type ShiroSees,
} from '@shiro/core'
import {
  ChevronRight,
  Eye,
  EyeOff,
  FileStack,
  FileText,
  Folder,
  FolderPlus,
  MoreHorizontal,
  NotebookPen,
  Pin,
  Plus,
  Shapes,
  Star,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOpenExtras } from '../../extras/open'
import { useBookmarks } from '../../composables/useBookmarks'
import { useNotesFold } from '../../composables/useNotesFold'
import { useTemplateQuestionsStore } from '../../stores/templateQuestions'
import { useTemplatesStore } from '../../stores/templates'
import { useAiStore } from '../../stores/ai'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import BookmarkList from '../base/BookmarkList.vue'
import NameDialog from '../base/NameDialog.vue'
import LinkedFrom from '../base/LinkedFrom.vue'
import NewMenu, { type NewItem } from '../base/NewMenu.vue'
import AimCard from './AimCard.vue'
import StructureStepCard from './StructureStepCard.vue'
import BeatsCard from './BeatsCard.vue'
import FoldTitle from './FoldTitle.vue'
import TipsCard from './TipsCard.vue'
import NoteCard from './NoteCard.vue'
import NoteLinksDialog from './NoteLinksDialog.vue'
import { titleFrom } from './noteText'
import ItemMenu from '../menu/ItemMenu.vue'
import NoteMenuItems from './NoteMenuItems.vue'
import NewItems from '../menu/NewItems.vue'
import { DOC_DRAG } from '../../composables/useCanvas'

// The one Notes panel, the same wherever the drawer is. On a scene, a chapter or a collection, a
// switch shows either what belongs to it or every note in the project, never both, so nothing is
// listed twice. This scene: its plan (aim, beats, tips), then its notes, sections built the same way
// (a title that folds it, with a +, quiet rows that open in place, a last row to type a new one
// into); the scene stays in the editor. The plan shows here only, never above the scene's text. All notes: the project's bookmarks and the vault's Notes/ folder as a tree, with
// the New menu. From a scene, a note from the tree opens in a tab of its own, after the scene's; on a
// note or the whole project it opens in place. Each note can be linked to scenes and entries.
const props = defineProps<{
  /** The scene or note open in Write. */
  current: string | null
  pinned: string | null
  /** Saves what is typed before a note moves, is renamed or goes to the trash. */
  flush: () => Promise<void>
  /** The scenes the drawer covers, whose notes come first; null on a note or the whole project. */
  linked?: string[] | null
  /** The scene a new note is linked to. */
  scene?: string | null
  /** The linked group's title: this scene, this chapter, this collection. */
  linkedLabel?: string
}>()
const emit = defineEmits<{
  open: [id: string, fresh?: boolean]
  /** Opens a note in a tab of its own, leaving the scene's tab as it is. */
  tab: [id: string]
  pin: [id: string | null]
  say: [text: string]
  /** Shows a passage of the scene: where a beat starts. */
  passage: [quote: string]
}>()
const { t } = useI18n()
const uid = useId()
const workspace = useWorkspaceStore()
const ai = useAiStore()
const notesFolded = useNotesFold('notes')

const root = computed<BinderNode | null>(() => {
  void workspace.version
  return workspace.vault?.notes ?? null
})
// ---------------------------------------------------------------- linked here

const scoped = computed(() => !!props.linked)
const linkedNotes = computed<BinderNode[]>(() => {
  void workspace.version
  const v = workspace.vault
  const ids = props.linked
  if (!v || !ids) return []
  return allNotes(v.notes).filter((x) => noteLinks(x).some((id) => ids.includes(id)))
})
/** The card being typed into. */
const editingId = ref<string | null>(null)
const quick = ref('')
/** A note from the field: its first line names it; a longer line is kept whole as its text. */
async function addQuick() {
  const v = workspace.vault
  const text = quick.value.trim()
  if (!v || !text || !props.scene) return
  const title = titleFrom(text)
  await props.flush()
  const node = await v.createScene(v.notes.id, title, undefined, title === text ? '' : text)
  await linkNote(v, node.id, props.scene, true)
  workspace.touch()
  quick.value = ''
  emit('say', t('notes.added', { title }))
}
async function unlink(id: string) {
  const v = workspace.vault
  if (!v || !props.scene) return
  await linkNote(v, id, props.scene, false)
  workspace.touch()
}
function trashId(id: string) {
  const n = workspace.vault?.node(id)
  if (n) void trash(n)
}

// ---------------------------------------------------------------- every note

/**
 * Which side of the switch shows on a scene, a chapter or a collection: what belongs to it, or
 * every note in the project. Per project, on this device; This scene to start with.
 */
type View = 'scene' | 'all'
const VIEW_KEY = 'shiro.notes.view'
function readViews(): Record<string, View> {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(VIEW_KEY) ?? '{}') as Record<string, View>
  } catch {
    return {}
  }
}
const views = ref(readViews())
const view = computed<View>(() =>
  scoped.value ? (views.value[workspace.currentId ?? ''] ?? 'scene') : 'all',
)
function setView(v: View) {
  views.value = { ...views.value, [workspace.currentId ?? '']: v }
  try {
    globalThis.localStorage?.setItem(VIEW_KEY, JSON.stringify(views.value))
  } catch {
    // Not kept on this device; the switch still works for now.
  }
}
const viewLabel = computed(() => props.linkedLabel ?? t('notes.linkedScene'))

const currentScene = computed(() => {
  void workspace.version
  const n = props.current ? workspace.vault?.node(props.current) : null
  return n?.kind === 'scene' ? n : null
})
/** The scene or note open in Write, for "Linked from". */
const currentDoc = computed(() => {
  void workspace.version
  return props.current && workspace.vault?.node(props.current) ? props.current : null
})

// ---------------------------------------------------------------- the tree

const expanded = ref(new Set<string>())
interface Row {
  node: BinderNode
  depth: number
  parent: BinderNode
}
const rows = computed<Row[]>(() => {
  // The vault keeps the same folder objects as they change: read the version to see the change.
  void workspace.version
  const out: Row[] = []
  const walk = (folder: BinderNode, depth: number) => {
    for (const c of folder.children) {
      out.push({ node: c, depth, parent: folder })
      if (c.kind === 'folder' && expanded.value.has(c.id)) walk(c, depth + 1)
    }
  }
  if (root.value) walk(root.value, 0)
  return out
})
/** The row that takes Tab (roving focus). */
const focusId = ref<string | null>(null)
const tabStop = computed(() =>
  rows.value.some((r) => r.node.id === focusId.value)
    ? focusId.value
    : (rows.value.find((r) => r.node.id === props.current)?.node.id ??
      rows.value[0]?.node.id ??
      null),
)
const tree = ref<HTMLElement>()
async function focusRow(id: string) {
  focusId.value = id
  await nextTick()
  tree.value?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)?.focus()
}
function toggle(id: string, open?: boolean) {
  const next = new Set(expanded.value)
  if (open ?? !next.has(id)) next.add(id)
  else next.delete(id)
  expanded.value = next
}
function activate(r: Row) {
  focusId.value = r.node.id
  if (r.node.kind === 'folder') toggle(r.node.id)
  else openNote(r.node.id)
}
/** From a scene, a note opens in a tab of its own, so the scene keeps its place. */
function openNote(id: string) {
  if (scoped.value && id !== props.current) emit('tab', id)
  else emit('open', id)
}
function onKey(e: KeyboardEvent, r: Row) {
  const i = rows.value.indexOf(r)
  const go = (j: number) => {
    const target = rows.value[j]
    if (target) void focusRow(target.node.id)
  }
  if (e.key === 'ArrowDown') go(i + 1)
  else if (e.key === 'ArrowUp') go(i - 1)
  else if (e.key === 'Home') go(0)
  else if (e.key === 'End') go(rows.value.length - 1)
  else if (e.key === 'ArrowRight' && r.node.kind === 'folder') {
    if (!expanded.value.has(r.node.id)) toggle(r.node.id, true)
    else go(i + 1)
  } else if (e.key === 'ArrowLeft') {
    if (r.node.kind === 'folder' && expanded.value.has(r.node.id)) toggle(r.node.id, false)
    else if (r.parent !== root.value) void focusRow(r.parent.id)
  } else if (e.key === 'Enter' || e.key === ' ') activate(r)
  else if (e.key === 'F2') startRename(r.node)
  else if (e.key === 'Delete' || (e.key === 'Backspace' && (e.metaKey || e.ctrlKey)))
    void trash(r.node)
  else return
  e.preventDefault()
}

// ---------------------------------------------------------------- changes

/** Where something new goes: the folder in focus, the folder of the note in focus, or the top. */
function target(): BinderNode | null {
  const v = workspace.vault
  if (!v) return null
  const r = rows.value.find((x) => x.node.id === focusId.value)
  if (!r) return v.notes
  return r.node.kind === 'folder' ? r.node : r.parent
}
const templates = useTemplatesStore()
const questions = useTemplateQuestionsStore()
/**
 * A new note, empty or from a note template (docs/templates). On a scene it is linked to the scene
 * and typed into as a card, here; elsewhere it opens in Write.
 */
/** New note from a template's two groups. */
const noteGroups = computed(() => templates.noteGroups())
async function newNote(picked?: AvailableTemplate<TextTemplate>) {
  const v = workspace.vault
  const linkTo = view.value === 'scene' ? props.scene : null
  const folder = linkTo ? v?.notes : target()
  if (!v || !folder) return
  await props.flush()
  // Picked, a template that asks opens its questions first (docs/templates/README.md,
  // “Questions when an item is made”); cancelled, no note.
  const answers = picked ? await questions.ask(picked) : {}
  if (!answers) return
  // The template picked (one from More templates taken into the book first), else the book's
  // default note template (docs/templates/README.md, “Defaults”), with its questions' defaults,
  // else a plain note.
  const make = async () => {
    const template = picked ? await templates.take(picked) : templates.defaultNote()
    const named = template?.name ?? t('notes.untitled')
    const made = template
      ? noteFromTemplate(
          template,
          await bookVariables(v, { title: named, world: workspace.world ?? undefined }),
          { answers, library: templates.items },
        )
      : null
    const node = await v.createScene(
      folder.id,
      made?.title || named,
      undefined,
      made?.body ?? '',
      // The note names its template (a variant picked, that one), so Save project as template
      // makes the next book's from it.
      noteTemplateMeta(made?.template ?? template),
    )
    if (linkTo) await linkNote(v, node.id, linkTo, true)
    return node
  }
  // Picked, one change in the book's history, its copy into the book included
  // (docs/templates/README.md, “History”).
  const node = picked ? await templates.action(picked, make) : await make()
  if (linkTo) {
    workspace.touch()
    editingId.value = node.id
    return
  }
  if (folder !== v.notes) toggle(folder.id, true)
  workspace.touch()
  focusId.value = node.id
  // From a scene's All notes, the note opens in a tab of its own and the scene keeps its place.
  if (scoped.value) emit('tab', node.id)
  else emit('open', node.id, true)
}
const openExtras = useOpenExtras()
const newItems = computed<(NewItem | null)[]>(() => [
  {
    id: 'note',
    label: t('notes.note'),
    icon: NotebookPen,
    testid: 'new-note',
    run: () => void newNote(),
  },
  // New note from a template, in the two groups of every template menu (docs/templates/README.md,
  // “Template menus”).
  ...(noteGroups.value.book.length || noteGroups.value.more.length
    ? [
        {
          id: 'templates',
          label: t('templates.newNote'),
          icon: FileStack,
          testid: 'new-note-from-template',
          templates: {
            groups: noteGroups.value,
            pick: (x: AvailableTemplate<ItemTemplate>) =>
              void newNote(x as AvailableTemplate<TextTemplate>),
          },
          run: () => {},
        },
      ]
    : []),
  {
    id: 'more-templates',
    label: t('extras.find.templates'),
    icon: Shapes,
    testid: 'new-note-more-templates',
    run: () => void openExtras('templates'),
  },
  null,
  {
    id: 'folder',
    label: t('notes.folderItem'),
    icon: FolderPlus,
    testid: 'new-note-folder',
    run: () => startName({ kind: 'folder' }),
  },
])
/** What the name dialog names; it stays set while the dialog closes, until the name is used. */
const naming = ref<null | { kind: 'folder' } | { kind: 'rename'; node: BinderNode }>(null)
const namingOpen = ref(false)
function startName(what: NonNullable<typeof naming.value>) {
  naming.value = what
  namingOpen.value = true
}
async function submitName(name: string) {
  const v = workspace.vault
  const n = naming.value
  naming.value = null
  if (!v || !n) return
  await props.flush()
  if (n.kind === 'folder') {
    const folder = target()
    if (!folder) return
    const made = await v.createFolder(folder.id, name)
    if (folder !== v.notes) toggle(folder.id, true)
    workspace.touch()
    void focusRow(made.id)
  } else {
    // Renaming a folder changes its id (its path): keep it open.
    const wasOpen = expanded.value.has(n.node.id)
    await workspace.renameDoc(n.node.id, name)
    if (wasOpen) toggle(n.node.id, true)
    workspace.touch()
    void focusRow(n.node.id)
  }
}
function startRename(node: BinderNode) {
  startName({ kind: 'rename', node })
}

/** Ids of a node and everything under it. */
function within(node: BinderNode): Set<string> {
  const ids = new Set<string>([node.id])
  for (const c of node.children) for (const id of within(c)) ids.add(id)
  return ids
}
function foldersFor(node: BinderNode) {
  const v = workspace.vault
  if (!v) return []
  const inside = within(node)
  const parent = v.parentOf(node.id)
  return noteFolders(v.notes).filter((f) => !inside.has(f.node.id) && f.node !== parent)
}
async function moveTo(node: BinderNode, folder: BinderNode, index = folder.children.length) {
  const v = workspace.vault
  if (!v || within(node).has(folder.id)) return
  await props.flush()
  await v.move(node.id, folder.id, index)
  if (folder !== v.notes) toggle(folder.id, true)
  workspace.touch()
  void focusRow(node.id)
}
async function trash(node: BinderNode) {
  const v = workspace.vault
  if (!v) return
  await props.flush()
  const gone = within(node)
  await v.trash(node.id)
  if (props.pinned && gone.has(props.pinned)) emit('pin', null)
  workspace.touch()
  emit('say', t('notes.trashed', { title: node.title || t('notes.untitled') }))
}
async function toggleLink(node: BinderNode) {
  const v = workspace.vault
  const scene = currentScene.value
  if (!v || !scene) return
  await linkNote(v, node.id, scene.id, !noteLinks(node).includes(scene.id))
  workspace.touch()
}
const linking = ref<string | null>(null)

const { store: bookmarks, open: openBookmark } = useBookmarks()
const markOf = (node: BinderNode): Bookmark => ({
  kind: node.kind === 'folder' ? 'folder' : 'doc',
  id: node.id,
})
const starred = (node: BinderNode) => bookmarks.has(markOf(node))
/** What a row's menu (NoteMenuItems) shows, and what each of its rows does. */
function menuOf(node: BinderNode) {
  const scene = currentScene.value
  return {
    node,
    label: label(node),
    pinned: node.id === props.pinned,
    linked: scene ? noteLinks(node).includes(scene.id) : null,
    starred: starred(node),
    sees: ai.toolsOff ? null : shiroSees(node),
    folders: foldersFor(node).map((f) => ({
      ...f,
      label: f.depth ? label(f.node) : t('notes.top'),
    })),
    open: () => openNote(node.id),
  }
}
function menuOn(node: BinderNode) {
  return {
    pin: () => emit('pin', node.id === props.pinned ? null : node.id),
    link: () => toggleLink(node),
    links: () => (linking.value = node.id),
    sees: (v: ShiroSees) => workspace.setShiroSees(node.id, v),
    star: () => bookmarks.toggle(markOf(node)),
    rename: () => startRename(node),
    move: (folder: BinderNode) => moveTo(node, folder),
    trash: () => trash(node),
  }
}
/**
 * Scenes and notes open here, with what is typed saved first, and folders of notes unfold in the
 * tree; chapters open as one text, entries in World.
 */
function openStarred(b: BookmarkItem) {
  if (b.kind === 'doc') openNote(b.id)
  else if (b.type === 'folder') void reveal(b.id)
  else openBookmark(b)
}
/** Unfolds the folders down to this one and puts the focus on it. */
async function reveal(id: string) {
  const v = workspace.vault
  const n = v?.node(id)
  if (!v || !n) return
  const next = new Set(expanded.value)
  for (let p = v.parentOf(id); p && p !== v.notes; p = v.parentOf(p.id)) next.add(p.id)
  next.add(id)
  expanded.value = next
  await focusRow(id)
}
// A folder's bookmark opened from World or Cmd+K.
const ui = useUiStore()
watch(
  () => ui.revealNote,
  (id) => {
    if (!id) return
    ui.revealNote = null
    void reveal(id)
  },
  { immediate: true },
)

// ---------------------------------------------------------------- drag and drop

const dragging = ref<string | null>(null)
const dropOn = ref<string | null>(null)
function onDragStart(e: DragEvent, r: Row) {
  dragging.value = r.node.id
  e.dataTransfer?.setData('text/plain', r.node.title)
  if (r.node.kind !== 'folder')
    e.dataTransfer?.setData(DOC_DRAG, JSON.stringify({ kind: 'doc', id: r.node.id }))
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copyMove'
}
function canDrop(r: Row | null) {
  const v = workspace.vault
  const n = dragging.value ? v?.node(dragging.value) : null
  if (!n) return false
  const into = r ? (r.node.kind === 'folder' ? r.node : r.parent) : v!.notes
  return !within(n).has(into.id)
}
function onDragOver(e: DragEvent, r: Row | null) {
  if (!canDrop(r)) return
  e.preventDefault()
  dropOn.value = r?.node.id ?? 'top'
}
async function onDrop(e: DragEvent, r: Row | null) {
  e.preventDefault()
  const v = workspace.vault
  const n = dragging.value ? v?.node(dragging.value) : null
  dragging.value = dropOn.value = null
  if (!v || !n || !canDrop(r)) return
  if (!r) await moveTo(n, v.notes)
  else if (r.node.kind === 'folder') await moveTo(n, r.node)
  else {
    // Onto a note: just before it, in its folder.
    const index = r.parent.children.indexOf(r.node)
    const from = r.parent.children.indexOf(n)
    await moveTo(n, r.parent, from >= 0 && from < index ? index - 1 : index)
  }
}
function onDragEnd() {
  dragging.value = dropOn.value = null
}

const label = (n: BinderNode) =>
  n.title || (n.kind === 'folder' ? t('notes.folder') : t('notes.untitled'))
</script>

<template>
  <aside class="notes" :aria-label="t('notes.title')" data-testid="notes-panel">
    <header v-if="scoped || view === 'all'" class="notes-head">
      <div
        v-if="scoped"
        class="shiro-segmented small"
        role="radiogroup"
        :aria-label="t('notes.view')"
        data-testid="notes-view"
      >
        <button
          type="button"
          role="radio"
          :aria-checked="view === 'scene'"
          data-testid="notes-view-scene"
          @click="setView('scene')"
        >
          {{ viewLabel }}
        </button>
        <button
          type="button"
          role="radio"
          :aria-checked="view === 'all'"
          data-testid="notes-view-all"
          @click="setView('all')"
        >
          {{ t('notes.all') }}
        </button>
      </div>
      <NewMenu
        v-if="view === 'all'"
        :items="newItems"
        keep-focus
        class="small"
        data-testid="notes-new"
      />
    </header>

    <template v-if="view === 'scene'">
      <StructureStepCard v-if="scene" class="group" :scene="scene" />
      <AimCard v-if="scene" class="group" :scene="scene" />
      <BeatsCard
        v-if="scene"
        class="group"
        :scene="scene"
        @passage="(q: string) => emit('passage', q)"
      />
      <TipsCard v-if="scene" class="group" :scene="scene" />
      <section class="group" :aria-labelledby="`${uid}-notes`" data-testid="linked-notes">
        <div class="group-title">
          <FoldTitle
            :id="`${uid}-notes`"
            :title="t('notes.title')"
            :folded="notesFolded"
            @toggle="notesFolded = !notesFolded"
          />
          <span v-if="linkedNotes.length" class="count">{{ linkedNotes.length }}</span>
          <span class="spacer" />
          <button
            v-if="scene && !notesFolded"
            type="button"
            class="head-btn"
            :aria-label="t('notes.newNote')"
            :title="t('notes.newNote')"
            data-testid="new-note"
            @click="newNote()"
          >
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <div v-if="!notesFolded" class="rows">
          <NoteCard
            v-for="x in linkedNotes"
            :key="x.id"
            :note="x"
            :scene="scene ?? null"
            :open-elsewhere="x.id === current || x.id === pinned"
            :pinned="x.id === pinned"
            :editing="editingId === x.id"
            @update:editing="(on: boolean) => (editingId = on ? x.id : null)"
            @tab="(id: string) => emit('tab', id)"
            @pin="(id: string | null) => emit('pin', id)"
            @links="(id: string) => (linking = id)"
            @unlink="unlink"
            @trash="trashId"
            @say="(text: string) => emit('say', text)"
          />
          <label v-if="scene" class="add-row">
            <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />
            <input
              v-model="quick"
              class="add-input"
              :placeholder="t('notes.addNote')"
              :aria-label="t('notes.quickAdd')"
              data-testid="quick-note"
              @keydown.enter.prevent="addQuick"
            />
          </label>
          <p v-else-if="!linkedNotes.length" class="empty">{{ t('scenePage.noLinked') }}</p>
        </div>
      </section>

      <LinkedFrom
        v-if="currentDoc"
        :id="currentDoc"
        class="for-scene"
        text-only
        :flush="flush"
        @open="(id: string) => emit('open', id)"
        @say="(text: string) => emit('say', text)"
      />
    </template>

    <template v-else>
      <LinkedFrom
        v-if="currentDoc && !scoped"
        :id="currentDoc"
        class="for-scene"
        :flush="flush"
        @open="(id: string) => emit('open', id)"
        @say="(text: string) => emit('say', text)"
      />
      <BookmarkList class="marks" :current="current" @open="openStarred" />

      <p v-if="!rows.length" class="empty">{{ t('notes.empty') }}</p>
      <ItemMenu v-else :disabled="view !== 'all'" testid="notes-space-menu">
        <ul
          ref="tree"
          class="tree"
          role="tree"
          :aria-label="t('notes.tree')"
          @dragover="(e) => onDragOver(e, null)"
          @drop="(e) => onDrop(e, null)"
        >
          <li
            v-for="r in rows"
            :key="r.node.id"
            class="row"
            :class="{
              current: r.node.id === current,
              drop: dropOn === r.node.id,
              dragging: dragging === r.node.id,
            }"
            :style="{ '--depth': r.depth }"
            draggable="true"
            @dragstart="(e) => onDragStart(e, r)"
            @dragover.stop="(e) => onDragOver(e, r)"
            @drop.stop="(e) => onDrop(e, r)"
            @dragend="onDragEnd"
          >
            <ItemMenu testid="note-menu">
              <div
                class="item"
                role="treeitem"
                :data-row="r.node.id"
                :tabindex="tabStop === r.node.id ? 0 : -1"
                :aria-level="r.depth + 1"
                :aria-expanded="r.node.kind === 'folder' ? expanded.has(r.node.id) : undefined"
                :aria-current="r.node.id === current ? 'page' : undefined"
                @click="activate(r)"
                @focus="focusId = r.node.id"
                @keydown="(e) => onKey(e, r)"
              >
                <ChevronRight
                  v-if="r.node.kind === 'folder'"
                  class="chev"
                  :class="{ open: expanded.has(r.node.id) }"
                  :size="14"
                  :stroke-width="1.8"
                  aria-hidden="true"
                />
                <span v-else class="chev" aria-hidden="true" />
                <component
                  :is="r.node.kind === 'folder' ? Folder : FileText"
                  :size="14"
                  :stroke-width="1.7"
                  aria-hidden="true"
                />
                <span class="name">{{ label(r.node) }}</span>
                <Star
                  v-if="starred(r.node)"
                  class="pin"
                  :size="14"
                  :stroke-width="1.8"
                  fill="currentColor"
                  :aria-label="t('bookmarks.starred')"
                />
                <Pin
                  v-if="r.node.id === pinned"
                  class="pin"
                  :size="14"
                  :stroke-width="1.8"
                  :aria-label="t('notes.pinned')"
                />
                <EyeOff
                  v-if="shiroSees(r.node) === 'never'"
                  class="pin"
                  :size="14"
                  :stroke-width="1.8"
                  :aria-label="t('sees.badge.never')"
                  data-sees="never"
                />
                <Eye
                  v-else-if="shiroSees(r.node) === 'always'"
                  class="pin"
                  :size="14"
                  :stroke-width="1.8"
                  :aria-label="t('sees.badge.always')"
                  data-sees="always"
                />
              </div>
              <template #items>
                <NoteMenuItems v-bind="menuOf(r.node)" v-on="menuOn(r.node)" />
              </template>
            </ItemMenu>
            <DropdownMenuRoot>
              <DropdownMenuTrigger
                class="more"
                :aria-label="t('notes.options', { title: label(r.node) })"
                :title="t('notes.options', { title: label(r.node) })"
              >
                <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
                  <NoteMenuItems v-bind="menuOf(r.node)" v-on="menuOn(r.node)" />
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </li>
        </ul>
        <template #items><NewItems :items="newItems" /></template>
      </ItemMenu>
    </template>

    <NameDialog
      v-model:open="namingOpen"
      :title="naming?.kind === 'rename' ? t('notes.rename') : t('notes.newFolder')"
      :label="
        naming?.kind === 'rename' && naming.node.kind !== 'folder'
          ? t('notes.noteName')
          : t('notes.folderName')
      "
      :initial="naming?.kind === 'rename' ? naming.node.title : ''"
      @submit="submitName"
    />
    <NoteLinksDialog
      v-if="linking"
      :note-id="linking"
      :open="!!linking"
      @update:open="(o: boolean) => !o && (linking = null)"
    />
  </aside>
</template>

<style scoped>
.notes {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow-y: auto;
  padding: 0 8px 24px 12px;
}
.notes-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin: 0 0 var(--space-4) 4px;
}
.notes-head > :only-child:not(.shiro-segmented) {
  margin-left: auto;
}
.marks,
.for-scene {
  margin: 0 0 14px;
}
/* Beats and Notes are built the same way: a small title with its count and a +, then quiet rows. */
.group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0 0 var(--space-5);
}
.group-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 24px;
  margin: 0 0 2px;
  padding: 0 0 0 8px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.spacer {
  flex: 1;
}
.count {
  font: var(--type-ui-caption);
  color: var(--ink-faint);
}
.head-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  cursor: pointer;
}
.head-btn:hover {
  color: var(--ink);
  background: var(--hover);
}
.head-btn:focus-visible {
  outline: 2px solid var(--focus);
}
.rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.add-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 32px;
  padding: 0 8px;
  border-radius: var(--radius-md);
  color: var(--ink-faint);
  cursor: text;
}
.add-row:hover,
.add-row:focus-within {
  background: var(--hover);
}
.add-input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink);
  outline: none;
}
.add-input::placeholder {
  color: var(--ink-faint);
}
.tree {
  list-style: none;
  margin: 0;
  padding: 0;
}
.empty {
  margin: 8px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.row {
  position: relative;
  display: flex;
  align-items: center;
  border-radius: var(--radius-md);
}
.row:hover,
.row:has(> [data-menu-open]) {
  background: var(--nav-hover);
}
.row.current {
  background: var(--nav-selected);
}
.row.drop {
  box-shadow: inset 0 0 0 2px var(--focus);
}
.row.dragging {
  opacity: 0.5;
}
.item {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: var(--nav-row-dense);
  padding: 0 4px 0 calc(4px + var(--depth) * 14px);
  border-radius: var(--radius-md);
  font: var(--type-ui-body);
  color: var(--ink-muted);
  cursor: default;
  outline: none;
}
.item:focus-visible {
  box-shadow: inset 0 0 0 2px var(--focus);
}
.row:hover .item,
.item[data-menu-open],
.row.current .item {
  color: var(--ink);
}
.chev {
  flex: none;
  width: 13px;
  color: var(--ink-faint);
  transition: transform var(--dur-press) var(--ease);
}
.chev.open {
  transform: rotate(90deg);
}
.name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pin {
  flex: none;
  color: var(--ink-muted);
}
.more {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  opacity: 0;
}
.row:hover .more,
.row:focus-within .more,
.more[data-state='open'] {
  opacity: 1;
}
.more:hover {
  color: var(--ink);
}
.more:focus-visible {
  opacity: 1;
  outline: 2px solid var(--focus);
}
@media (prefers-reduced-motion: reduce) {
  .chev {
    transition: none;
  }
}
</style>
