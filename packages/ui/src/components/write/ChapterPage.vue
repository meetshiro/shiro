<script setup lang="ts">
import type { BinderNode } from '@shiro/core'
import { BookOpen, ChevronRight, FileStack, LayoutGrid, List, Plus } from 'lucide-vue-next'
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { digitsOf, regroup, skipSeparator } from '../../composables/groupedDigits'
import { useBoardRights } from '../../composables/useBoardRights'
import { useBookNames } from '../../composables/useBookNames'
import { boardScene, useBoard } from '../../composables/useBoard'
import { useNewScene } from '../../composables/useNewScene'
import { useReferences } from '../../composables/useReferences'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import MarkdownText from '../base/MarkdownText.vue'
import RichField from '../base/RichField.vue'
import BoardCard from '../board/BoardCard.vue'
import FolderTemplateMenu from '../templates/FolderTemplateMenu.vue'
import ChapterNameIdeas from './ChapterNameIdeas.vue'

// A chapter as a page in Write, as a World folder opens as one (WorldFolder.vue): the way back to the
// book, the chapter's name with its counts and the story time it spans, a summary the writer types,
// a word target with its bar, and its scenes as the Board's cards or as a list. What a chapter
// template asked of the chapter (its `brief`) shows faint where the summary goes until the writer
// writes one, as a scene's brief shows in its description. Its row in the
// outline opens it; its arrow still folds it. Summary and target live in the chapter folder's
// `.folder.json` (Vault.updateFolder), so they move with the chapter. A chapter in a part has the
// part in its path; a part has a page of its own (PartPage.vue).
const props = defineProps<{ id: string }>()
const emit = defineEmits<{
  /** Open a scene, as Write shows scenes. */
  open: [id: string]
  /** Open a scene in a new tab. */
  tab: [id: string]
  /** The chapter as one text, in the whole book. */
  read: [first: string]
  /** The book's title page. */
  book: []
  /** The part's page, from the chapter's path. */
  chapter: [id: string, newTab: boolean]
}>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const rights = useBoardRights()
const board = useBoard()
/** The chapter's or the book's default scene template, as everywhere a scene is made by hand. */
const { newScene: makeScene } = useNewScene()
/** Scenes are sections outside fiction, or when the writer says so (Settings › Book › Names). */
const names = useBookNames()
const sections = computed(() => names.value.scene === 'section')
const newLabel = computed(() =>
  sections.value ? t('chapterPage.newSection') : t('chapterPage.newScene'),
)

const folder = computed<BinderNode | null>(() => {
  void workspace.version
  const f = workspace.vault?.node(props.id)
  return f?.kind === 'folder' ? f : null
})
const book = computed(() => {
  void workspace.version
  return workspace.vault?.project.title || t('continuous.book')
})
const scenes = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v || !folder.value) return []
  return v
    .scenes(folder.value)
    .map((s) => boardScene(s, board.labels.value, board.keywords.value, board.fields.value))
})
const words = computed(() => scenes.value.reduce((a, s) => a + s.node.words, 0))
/** The part the chapter is in. */
const part = computed(() => {
  void workspace.version
  const v = workspace.vault
  const p = folder.value ? v?.partOf(folder.value.id) : undefined
  return p ?? null
})
function openChapter(e: MouseEvent, id: string) {
  emit('chapter', id, e.metaKey || e.ctrlKey || e.button === 1)
}
/** Reading time at 250 words a minute, never under one. */
const minutes = computed(() => Math.max(1, Math.round(words.value / 250)))
/** The story time from the first scene that has one to the last, when they differ. */
const span = computed(() => {
  const times = scenes.value.map((s) => s.info.storyTime).filter((x): x is string => !!x)
  if (!times.length) return null
  const from = times[0]!
  const to = times[times.length - 1]!
  return from === to ? from : t('chapterPage.span', { from, to })
})
const canEdit = computed(() => !!folder.value && rights.value.folder(folder.value.path))
const untitled = computed(() => t('write.untitled'))

// ---------------------------------------------------------------- name

// The name is typed in place, as a scene's title above its text: Enter or leaving keeps it, Escape
// puts it back. Once the writer names a chapter, it keeps that name wherever it moves.
const sceneMenu = useSceneMenu()
const mayName = computed(() => !!folder.value && sceneMenu.mayRename(folder.value.id))
async function rename(e: Event) {
  const el = e.target as HTMLInputElement
  const f = folder.value
  const title = el.value.trim()
  if (!f || !title || title === f.title) {
    if (f) el.value = f.title
    return
  }
  await sceneMenu.rename(f.id, title)
}
function cancelRename(e: KeyboardEvent) {
  const el = e.target as HTMLInputElement
  el.value = folder.value?.title ?? ''
  el.blur()
}

// ---------------------------------------------------------------- summary

const summary = ref('')
const summaryFocused = ref(false)
// The vault's nodes are not reactive: the book's version says when a chapter's details changed.
watch(
  () => (void workspace.version, folder.value?.meta.summary),
  (s) => {
    if (!summaryFocused.value) summary.value = typeof s === 'string' ? s : ''
  },
  { immediate: true },
)
/** The prompts a chapter template left, shown where the summary goes while it is empty. */
const brief = computed(() => {
  void workspace.version
  const b = folder.value?.meta.brief
  return typeof b === 'string' ? b.trim() : ''
})
const summaryField = ref<InstanceType<typeof RichField>>()
/** [[Links]] drawn as in a scene, and opened with Cmd-click. */
const references = useReferences(() => null)
/** The brief's lines, the room the empty summary keeps for them (its placeholder takes none). */
const briefLines = computed(() =>
  !summary.value.trim() && brief.value ? brief.value.split('\n').length : 0,
)
/** A press on the box's edge goes to the text, as a press inside it does. */
function pressSummary(e: MouseEvent) {
  if (e.target !== e.currentTarget || !canEdit.value) return
  e.preventDefault()
  summaryField.value?.focus()
}
function leaveSummary(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  ;(e.target as HTMLElement).blur()
}
async function saveSummary() {
  summaryFocused.value = false
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || !canEdit.value) return
  const now = typeof f.meta.summary === 'string' ? f.meta.summary : ''
  if (summary.value.trim() === now.trim()) return
  await v.updateFolder(f.id, { summary: summary.value.trim() })
  workspace.touch()
}

// ---------------------------------------------------------------- target

const target = computed(() => {
  void workspace.version
  const x = folder.value?.meta.target
  return typeof x === 'number' && x > 0 ? x : null
})
const percent = computed(() =>
  target.value ? Math.min(100, Math.round((100 * words.value) / target.value)) : 0,
)
const editingTarget = ref(false)
const targetDraft = ref('')
const targetEl = ref<HTMLInputElement>()
function editTarget() {
  targetDraft.value = target.value ? n(target.value, 'count') : ''
  editingTarget.value = true
  void nextTick(() => targetEl.value?.select())
}
async function saveTarget() {
  if (!editingTarget.value) return
  editingTarget.value = false
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || !canEdit.value) return
  const x = Number(digitsOf(targetDraft.value))
  const next = Number.isFinite(x) && x > 0 ? x : null
  if (next === target.value) return
  await v.updateFolder(f.id, { target: next })
  workspace.touch()
}
function targetKey(e: KeyboardEvent) {
  if (e.key === 'Enter') void saveTarget()
  else if (e.key === 'Escape') {
    e.stopPropagation()
    editingTarget.value = false
  }
}

// ---------------------------------------------------------------- scenes

/** Cards or a list, the same for every chapter, kept in this browser. */
const VIEW_KEY = 'shiro.write.chapterView'
function savedView(): 'grid' | 'list' {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}
const view = ref(savedView())
watch(view, (v) => {
  try {
    localStorage.setItem(VIEW_KEY, v)
  } catch {
    // The choice lasts for this visit.
  }
})

function open(e: MouseEvent, id: string) {
  if (e.metaKey || e.ctrlKey || e.button === 1) emit('tab', id)
  else emit('open', id)
}
async function newScene() {
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || !canEdit.value) return
  const node = await makeScene(f.id)
  if (!node) return
  workspace.touch()
  emit('open', node.id)
}
function read() {
  const first = scenes.value[0]?.node.id
  if (first) emit('read', first)
}
/** Save as template: the dialog is the one the chapter's menu opens (SceneMenuHost). */
const templates = useTemplatesStore()
function saveAsTemplate() {
  if (folder.value) templates.savingChapter = folder.value.id
}
</script>

<template>
  <div v-if="folder" class="chapter-page" data-testid="chapter-page">
    <header class="top">
      <nav class="crumb" :aria-label="t('chapterPage.path')">
        <a href="#" class="back" @click.prevent="emit('book')">{{ book }}</a>
        <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        <template v-if="part">
          <a
            href="#"
            class="back"
            data-testid="chapter-part"
            @click.prevent="openChapter($event, part.id)"
            @auxclick.prevent="$event.button === 1 && openChapter($event, part.id)"
            >{{ part.title }}</a
          >
          <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        </template>
        <span aria-current="page">{{ folder.title }}</span>
      </nav>
      <div class="tools">
        <div class="seg" role="radiogroup" :aria-label="t('chapterPage.view')">
          <button
            type="button"
            role="radio"
            :aria-checked="view === 'grid'"
            :aria-label="t('chapterPage.grid')"
            :title="t('chapterPage.grid')"
            data-testid="chapter-view-grid"
            @click="view = 'grid'"
          >
            <LayoutGrid :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="view === 'list'"
            :aria-label="t('chapterPage.list')"
            :title="t('chapterPage.list')"
            data-testid="chapter-view-list"
            @click="view = 'list'"
          >
            <List :size="16" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </div>
        <button
          v-if="scenes.length"
          type="button"
          class="tool"
          data-testid="chapter-read"
          @click="read"
        >
          <BookOpen :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('chapterPage.read') }}
        </button>
        <FolderTemplateMenu v-if="canEdit" :folder-id="folder.id" />
        <button
          v-if="canEdit"
          type="button"
          class="tool"
          data-testid="chapter-save-template"
          @click="saveAsTemplate"
        >
          <FileStack :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('templates.saveAs') }}
        </button>
        <button
          v-if="canEdit"
          type="button"
          class="tool"
          data-testid="chapter-new-scene"
          @click="newScene"
        >
          <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{
            sections ? t('chapterPage.section') : t('chapterPage.scene')
          }}
        </button>
      </div>
    </header>

    <div class="intro">
      <h1 v-if="mayName">
        <input
          class="name"
          :value="folder.title"
          :aria-label="t('chapterPage.name')"
          :lang="workspace.vault?.project.language"
          data-testid="chapter-name"
          @change="rename"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          @keydown.esc.prevent="cancelRename"
        />
      </h1>
      <h1 v-else>{{ folder.title }}</h1>
      <p class="lede" data-testid="chapter-counts">
        {{
          sections
            ? t('chapterPage.sections', { n: scenes.length }, scenes.length)
            : t('chapterPage.scenes', { n: scenes.length }, scenes.length)
        }}
        ·
        {{ t('chapterPage.words', { n: n(words) }, words) }}
        <template v-if="words"> · {{ t('chapterPage.minutes', { n: minutes }) }}</template>
        <template v-if="span"> · {{ span }}</template>
      </p>
      <ChapterNameIdeas v-if="mayName && scenes.length" :id="folder.id" />
      <!-- Formatted as it is typed (bold, italics, lists), kept as Markdown. -->
      <div
        class="summary"
        :class="{ editable: canEdit }"
        :style="briefLines ? { '--brief-lines': briefLines } : undefined"
        :data-brief="brief ? '' : undefined"
        @mousedown="pressSummary"
      >
        <RichField
          ref="summaryField"
          v-model="summary"
          :lang="workspace.vault?.project.language"
          :readonly="!canEdit"
          :label="t('chapterPage.summaryLabel')"
          :placeholder="brief || (canEdit ? t('chapterPage.summary') : '')"
          :references="references"
          testid="chapter-summary"
          @focus="summaryFocused = true"
          @blur="saveSummary"
          @keydown="leaveSummary"
        />
      </div>
      <div class="target" data-testid="chapter-target">
        <template v-if="editingTarget">
          <label class="target-edit">
            <span>{{ t('chapterPage.target') }}</span>
            <input
              ref="targetEl"
              :value="targetDraft"
              inputmode="numeric"
              autocomplete="off"
              class="target-input"
              data-testid="chapter-target-input"
              @beforeinput="skipSeparator"
              @input="
                targetDraft = regroup($event.target as HTMLInputElement, (x) => n(x, 'count'))
              "
              @blur="saveTarget"
              @keydown="targetKey"
            />
          </label>
        </template>
        <template v-else-if="target">
          <div
            class="bar"
            role="progressbar"
            :aria-label="t('chapterPage.target')"
            :aria-valuenow="words"
            aria-valuemin="0"
            :aria-valuemax="target"
          >
            <span :style="{ width: `${percent}%` }" />
          </div>
          <button type="button" class="bar-meta" :disabled="!canEdit" @click="editTarget">
            {{ t('chapterPage.of', { words: n(words), target: n(target) }) }}
          </button>
        </template>
        <button v-else-if="canEdit" type="button" class="set-target" @click="editTarget">
          {{ t('chapterPage.setTarget') }}
        </button>
      </div>
    </div>

    <p v-if="!scenes.length" class="hint">
      {{ sections ? t('chapterPage.emptySections') : t('chapterPage.empty') }}
    </p>

    <div v-if="view === 'grid'" class="cards">
      <button v-if="canEdit" type="button" class="add" :aria-label="newLabel" @click="newScene">
        <Plus :size="20" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ newLabel }}</span>
      </button>
      <a
        v-for="s in scenes"
        :key="s.node.id"
        href="#"
        class="card"
        :data-scene="s.node.id"
        data-testid="chapter-scene"
        @click.prevent="open($event, s.node.id)"
        @auxclick.prevent="$event.button === 1 && open($event, s.node.id)"
      >
        <BoardCard :scene="s" :untitled="untitled" />
      </a>
    </div>
    <div
      v-else-if="view === 'list' && scenes.length"
      class="table"
      role="table"
      :aria-label="folder.title"
    >
      <div class="row head" role="row">
        <span role="columnheader">#</span>
        <span role="columnheader">{{
          sections ? t('chapterPage.col.section') : t('chapterPage.col.scene')
        }}</span>
        <span role="columnheader">{{ t('chapterPage.col.pov') }}</span>
        <span role="columnheader">{{ t('chapterPage.col.when') }}</span>
        <span role="columnheader">{{ t('chapterPage.col.status') }}</span>
        <span role="columnheader" class="num">{{ t('chapterPage.col.words') }}</span>
      </div>
      <a
        v-for="(s, i) in scenes"
        :key="s.node.id"
        href="#"
        class="row"
        role="row"
        :data-scene="s.node.id"
        data-testid="chapter-scene"
        @click.prevent="open($event, s.node.id)"
        @auxclick.prevent="$event.button === 1 && open($event, s.node.id)"
      >
        <span role="cell" class="no">{{ i + 1 }}</span>
        <span role="cell" class="main">
          <span class="name"
            ><i
              v-if="s.label"
              class="dot"
              :style="{ background: `var(--label-${s.label.color})` }"
              aria-hidden="true"
            />{{ s.node.title || untitled }}</span
          >
          <MarkdownText v-if="s.info.synopsis" class="syn" :text="s.info.synopsis" compact inert />
        </span>
        <span role="cell" class="meta">{{ s.info.pov }}</span>
        <span role="cell" class="meta">{{ s.info.storyTime }}</span>
        <span role="cell" class="meta">{{ s.info.status }}</span>
        <span role="cell" class="meta num">{{ n(s.node.words) }}</span>
      </a>
    </div>
  </div>
</template>

<style scoped>
.chapter-page {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding: 0 32px 64px;
  display: flex;
  flex-direction: column;
  gap: 24px;
  font: var(--type-ui-body);
  color: var(--ink);
}
a {
  color: inherit;
  text-decoration: none;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.crumb {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  color: var(--ink-muted);
}
.back:hover {
  color: var(--ink);
  text-decoration: underline;
}
.crumb [aria-current] {
  color: var(--ink);
}
.tools {
  display: flex;
  align-items: center;
  gap: 8px;
}
.seg {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.seg button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 26px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-muted);
}
.seg button[aria-checked='true'] {
  background: var(--sheet);
  color: var(--ink);
}
.tool {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border: 0;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.tool:hover,
.add:hover {
  background: var(--hover);
}
.intro {
  display: flex;
  flex-direction: column;
}
h1 {
  margin: 0;
  font: var(--type-display);
}
/* The name as a field that looks like the heading, grounded under the pointer and while typed in,
   as the summary under it. */
.name {
  width: calc(100% + 16px);
  margin: 0 0 0 -8px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  font: inherit;
  color: var(--ink);
}
/* A field crops its text to its line box, padding or not: a line tall enough for the serif's
   descenders, the margin keeping the heading's line. */
input.name {
  margin-block: calc((50px - 1.4em) / 2);
  padding-block: 0;
  line-height: 1.4;
}
.name:hover:not(:focus) {
  background: var(--hover);
}
.name:focus {
  outline: none;
  background: var(--sheet-sunken);
}
.lede {
  margin: 4px 0 0;
  color: var(--ink-muted);
}
.summary {
  margin: 16px 0 0 -8px;
  max-width: 62ch;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 1.55;
  color: var(--ink);
}
.summary.editable {
  cursor: text;
}
/* Room for every line of the brief, which the prompt shows without taking any. */
.summary :deep(.rich-field .field-text) {
  min-height: calc(var(--brief-lines, 1) * 1.55em);
}
/* The prompt, a chapter template's brief over several lines, faint and in italics. */
.summary :deep(p.is-editor-empty:first-child)::before,
.summary :deep(.rich-field.plain)::placeholder {
  color: var(--ink-faint);
  font-style: italic;
  white-space: pre-wrap;
}
.summary.editable:hover {
  background: var(--hover);
}
.summary:focus-within {
  background: var(--sheet-sunken);
}
.target {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.bar {
  width: 320px;
  max-width: 100%;
  height: 4px;
  border-radius: 2px;
  background: var(--sheet-sunken);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  border-radius: 2px;
  background: var(--ink-muted);
}
.bar-meta,
.set-target {
  padding: 0;
  border: 0;
  background: transparent;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.bar-meta:not(:disabled):hover,
.set-target:hover {
  color: var(--ink);
  text-decoration: underline;
}
.target-edit {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.target-input {
  width: 96px;
  padding: 3px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  box-shadow: inset 0 0 0 1px var(--field-edge, var(--line));
  font: var(--type-ui-body);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.hint {
  margin: 0;
  color: var(--ink-faint);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 16px;
}
.card {
  display: block;
  min-width: 0;
  border-radius: var(--radius-md);
}
.add {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 120px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  box-shadow: inset 0 0 0 1.5px var(--line);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.table {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) 110px 130px 110px 64px;
  align-items: start;
  gap: 12px;
  padding: 10px 8px;
  border-radius: var(--radius-sm);
}
a.row:hover {
  background: var(--hover);
}
.row.head {
  padding-block: 4px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.no {
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}
.main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.name {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
}
.dot {
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.syn {
  color: var(--ink-muted);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.meta {
  color: var(--ink-muted);
  overflow: hidden;
  text-overflow: ellipsis;
}
.num {
  text-align: end;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 699px) {
  .chapter-page {
    padding-inline: 16px;
  }
  .row {
    grid-template-columns: 24px minmax(0, 1fr) 56px;
  }
  .row > :nth-child(3),
  .row > :nth-child(4),
  .row > :nth-child(5) {
    display: none;
  }
}
a:focus-visible,
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
