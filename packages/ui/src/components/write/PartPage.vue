<script setup lang="ts">
import {
  isBookLanguage,
  isPartTitle,
  partLabel,
  type AvailableTemplate,
  type BinderNode,
  type ChapterTemplate,
} from '@shiro/core'
import { BookOpen, ChevronDown, ChevronRight, LayoutTemplate, Plus } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardRights } from '../../composables/useBoardRights'
import { useBookNames } from '../../composables/useBookNames'
import { useNewChapter } from '../../composables/useNewChapter'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'
import RichField from '../base/RichField.vue'
import FolderTemplateMenu from '../templates/FolderTemplateMenu.vue'
import TemplateMenuItems from '../templates/TemplateMenuItems.vue'

// A part of the book as its own page in Write, the way a printed book opens a part: a page left
// mostly blank, with the part's place ("Part One"), its name and, if the writer gives it one, an
// epigraph, as Export prints them (compile/book.ts). Its contents sit lower down, as a quiet table
// of contents: the part's own scenes, then its chapters, each opening its page, and a way to add a
// chapter at the end, from the part's or the book's chapter template or one picked. What the
// writer plans for the part (its summary, its word target, how far
// its scenes have come) is in the panel beside it (PartDetails.vue), not on the page. The epigraph
// lives in the part folder's `.folder.json` (Vault.updateFolder), so it moves with the part.
const props = defineProps<{ id: string }>()
const emit = defineEmits<{
  /** Open a scene, as Write shows scenes. */
  open: [id: string]
  /** Open a scene in a new tab. */
  tab: [id: string]
  /** The part as one text, in the whole book. */
  read: [first: string]
  /** The book's title page. */
  book: []
  /** A chapter's page, from the contents. */
  chapter: [id: string, newTab: boolean]
}>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
/** The part's or the book's chapter template, as everywhere a chapter is made by hand. */
const { newChapter: makeChapter } = useNewChapter()
const templates = useTemplatesStore()
const rights = useBoardRights()
const names = useBookNames()
const sections = computed(() => names.value.scene === 'section')

const folder = computed<BinderNode | null>(() => {
  void workspace.version
  const f = workspace.vault?.node(props.id)
  return f?.kind === 'folder' ? f : null
})
const book = computed(() => {
  void workspace.version
  return workspace.vault?.project.title || t('continuous.book')
})
const lang = computed(() => workspace.vault?.project.language)
const canEdit = computed(() => !!folder.value && rights.value.folder(folder.value.path))
const untitled = computed(() => t('write.untitled'))

/** Its place among the book's parts, as Export prints it ("Part One"); none for a name of that shape. */
const label = computed(() => {
  void workspace.version
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || isPartTitle(lang.value, f.title)) return ''
  const at = v.outline().parts.findIndex((p) => p.node === f)
  if (at < 0) return ''
  const l = lang.value
  return partLabel(at + 1, 'word', isBookLanguage(l) ? l : 'en')
})

/** A row of the part's contents: one of its own scenes, or a chapter with its counts. */
type Row =
  | { kind: 'scene'; id: string; title: string; words: number }
  | { kind: 'chapter'; id: string; title: string; scenes: number; words: number }
/** In reading order: the part's own scenes, then its chapters with their counts. */
const contents = computed<Row[]>(() => {
  void workspace.version
  const v = workspace.vault
  const f = folder.value
  if (!v || !f) return []
  const out: Row[] = []
  for (const c of f.children) {
    if (c.kind === 'scene')
      out.push({ kind: 'scene', id: c.id, title: c.title || untitled.value, words: c.words })
    else if (c.kind === 'folder')
      out.push({
        kind: 'chapter',
        id: c.id,
        title: c.title,
        scenes: v.scenes(c).length,
        words: c.words,
      })
  }
  return out
})
const chapterCount = computed(() => contents.value.filter((c) => c.kind === 'chapter').length)
const firstScene = computed(() => {
  void workspace.version
  const f = folder.value
  return f ? (workspace.vault?.scenes(f)[0]?.id ?? null) : null
})

function openRow(e: MouseEvent, row: Row) {
  const newTab = e.metaKey || e.ctrlKey || e.button === 1
  if (row.kind === 'chapter') emit('chapter', row.id, newTab)
  else if (newTab) emit('tab', row.id)
  else emit('open', row.id)
}
function read() {
  if (firstScene.value) emit('read', firstScene.value)
}
/**
 * A new chapter at the part's end (Shiro names it after its place), from the template picked,
 * else the part's or the book's default, with its first scene opened.
 */
async function newChapter(template?: AvailableTemplate<ChapterTemplate>) {
  const f = folder.value
  if (!f || !canEdit.value) return
  const made = await makeChapter(f.id, { template: template ?? null })
  const node = made?.scenes[0]
  if (node) emit('open', node.id)
}
/** New chapter from a template, the part's own default first. */
const chapterGroups = computed(() => {
  void workspace.version
  return templates.chapterGroups(props.id)
})
const hasChapterTemplates = computed(
  () => chapterGroups.value.book.length + chapterGroups.value.more.length > 0,
)

// ---------------------------------------------------------------- name

// Typed in place, as a chapter's: Enter or leaving keeps it, Escape puts it back.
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

// ---------------------------------------------------------------- epigraph

const epigraph = ref('')
const epigraphFocused = ref(false)
// The vault's nodes are not reactive: the book's version says when the part's details changed.
watch(
  () => (void workspace.version, folder.value?.meta.epigraph),
  (s) => {
    if (!epigraphFocused.value) epigraph.value = typeof s === 'string' ? s : ''
  },
  { immediate: true },
)
const epigraphField = ref<InstanceType<typeof RichField>>()
/** A press on the box's edge goes to the text, as a press inside it does. */
function pressEpigraph(e: MouseEvent) {
  if (e.target !== e.currentTarget || !canEdit.value) return
  e.preventDefault()
  epigraphField.value?.focus()
}
function leaveEpigraph(e: KeyboardEvent) {
  if (e.key === 'Escape') (e.target as HTMLElement).blur()
}
async function saveEpigraph() {
  epigraphFocused.value = false
  const v = workspace.vault
  const f = folder.value
  if (!v || !f || !canEdit.value) return
  const now = typeof f.meta.epigraph === 'string' ? f.meta.epigraph : ''
  if (epigraph.value.trim() === now.trim()) return
  await v.updateFolder(f.id, { epigraph: epigraph.value.trim() })
  workspace.touch()
}
</script>

<template>
  <div v-if="folder" class="part-page" data-testid="part-page">
    <header class="top">
      <nav class="crumb" :aria-label="t('partPage.path')">
        <a href="#" class="back" @click.prevent="emit('book')">{{ book }}</a>
        <ChevronRight :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span aria-current="page">{{ folder.title }}</span>
      </nav>
      <div class="tools">
        <FolderTemplateMenu v-if="canEdit" :folder-id="folder.id" />
        <FolderTemplateMenu v-if="canEdit" :folder-id="folder.id" kind="chapter" />
        <button v-if="firstScene" type="button" class="tool" data-testid="part-read" @click="read">
          <BookOpen :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('partPage.read') }}
        </button>
      </div>
    </header>

    <!-- The part's own page, as it prints: its place, its name, its epigraph, and room around them. -->
    <div class="leaf">
      <p v-if="label" class="label" data-testid="part-label">{{ label }}</p>
      <h1 v-if="mayName">
        <input
          class="name"
          :value="folder.title"
          :aria-label="t('partPage.name')"
          :lang="lang"
          data-testid="part-name"
          @change="rename"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
          @keydown.esc.prevent="cancelRename"
        />
      </h1>
      <h1 v-else class="name">{{ folder.title }}</h1>
      <!-- Formatted as it is typed and as it prints (italics, lines of verse), kept as Markdown. -->
      <div
        v-if="canEdit || epigraph"
        class="epigraph"
        :class="{ editable: canEdit, empty: !epigraph.trim() }"
        :title="canEdit ? t('partPage.epigraphHint') : undefined"
        @mousedown="pressEpigraph"
      >
        <RichField
          ref="epigraphField"
          v-model="epigraph"
          :lang="lang"
          :readonly="!canEdit"
          :label="t('partPage.epigraphLabel')"
          :placeholder="canEdit ? t('partPage.epigraph') : ''"
          testid="part-epigraph"
          @focus="epigraphFocused = true"
          @blur="saveEpigraph"
          @keydown="leaveEpigraph"
        />
      </div>
    </div>

    <!-- Lower down, what the part holds: a table of contents more than a list to work in. -->
    <section class="contents" :aria-label="t('partPage.contents')" data-testid="part-contents">
      <h2 class="t-section-title">{{ t('partPage.contents') }}</h2>
      <p v-if="!chapterCount" class="hint">{{ t('partPage.empty') }}</p>
      <ol class="rows">
        <li v-for="c in contents" :key="c.id">
          <a
            href="#"
            class="row"
            :class="c.kind"
            :data-testid="c.kind === 'chapter' ? 'part-chapter' : 'part-scene'"
            @click.prevent="openRow($event, c)"
            @auxclick.prevent="$event.button === 1 && openRow($event, c)"
          >
            <span class="title">{{ c.title }}</span>
            <span class="dots" aria-hidden="true" />
            <span class="meta"
              ><template v-if="c.kind === 'chapter'"
                >{{
                  sections
                    ? t('chapterPage.sections', { n: c.scenes }, c.scenes)
                    : t('chapterPage.scenes', { n: c.scenes }, c.scenes)
                }}
                · </template
              >{{ t('chapterPage.words', { n: n(c.words) }, c.words) }}</span
            >
          </a>
        </li>
      </ol>
      <div class="foot">
        <button
          v-if="canEdit"
          type="button"
          class="add"
          :aria-label="t('partPage.newChapterLabel')"
          data-testid="part-new-chapter"
          @click="newChapter()"
        >
          <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{ t('partPage.newChapter') }}
        </button>
        <DropdownMenuRoot v-if="canEdit && hasChapterTemplates">
          <DropdownMenuTrigger class="add" data-testid="part-new-chapter-template">
            <LayoutTemplate :size="16" :stroke-width="1.8" aria-hidden="true" />{{
              t('templates.chapter.newChapter')
            }}<ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
              <TemplateMenuItems :groups="chapterGroups" @pick="(x) => newChapter(x)" />
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
        <span v-if="chapterCount" class="total" data-testid="part-total">{{
          t('partPage.total', {
            chapters: t('partPage.chapters', { n: chapterCount }, chapterCount),
            words: t('chapterPage.words', { n: n(folder.words) }, folder.words),
          })
        }}</span>
      </div>
    </section>
  </div>
</template>

<style scoped>
.part-page {
  width: 100%;
  max-width: 720px;
  min-height: 100%;
  margin: 0 auto;
  padding: 0 32px 64px;
  display: flex;
  flex-direction: column;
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
  gap: var(--space-2);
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
.tool:hover {
  background: var(--hover);
}

/* The page itself: a third of the way down, centred, the way a part opens in print. */
.leaf {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-4);
  padding: calc(18 * var(--vh)) 0 var(--space-8);
  text-align: center;
}
.label {
  margin: 0;
  font: var(--type-overline);
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
h1 {
  width: 100%;
  margin: 0;
  font: var(--type-display-xl);
}
.name {
  display: block;
  width: 100%;
  /* Room for the serif's descenders, which a field crops at its edge; the margin keeps the layout. */
  margin: -0.2em 0;
  padding: 0.2em 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  font: var(--type-display-xl);
  color: var(--ink);
  text-align: center;
  text-overflow: ellipsis;
}
/* A field crops its text to its line box, padding or not: a line tall enough for the serif's
   descenders, the margin keeping the heading's line. */
input.name {
  margin-block: calc((72px - 1.4em) / 2);
  padding-block: 0;
  line-height: 1.4;
}
input.name:hover:not(:focus) {
  background: var(--hover);
}
input.name:focus {
  outline: none;
  background: var(--sheet-sunken);
}
.epigraph {
  width: min(100%, 44ch);
  margin-top: var(--space-4);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-family: var(--font-serif);
  font-size: 18px;
  font-style: italic;
  line-height: 1.55;
  color: var(--ink-muted);
  text-align: center;
}
.epigraph.editable {
  cursor: text;
}
/* In the field's text the epigraph's own colour, and italics set off in roman as print sets them. */
.epigraph :deep(.rich-field .field-text),
.epigraph :deep(.rich-field.plain) {
  color: inherit;
  text-align: inherit;
}
.epigraph :deep(em) {
  font-style: normal;
}
/* The prompt centred, as the text it waits for. */
.epigraph :deep(p.is-editor-empty:first-child) {
  position: relative;
}
.epigraph :deep(.rich-field p.is-editor-empty:first-child)::before {
  position: absolute;
  inset: 0 0 auto;
  float: none;
  height: auto;
  color: var(--ink-faint);
}
.epigraph :deep(.rich-field.plain)::placeholder {
  color: var(--ink-faint);
}
/* Empty, it waits out of sight until the page is pointed at or the field is reached, so the page
   stays blank; with no pointer to hover, it shows. */
@media (hover: hover) {
  .epigraph.empty:not(:focus-within) :deep(.rich-field p.is-editor-empty:first-child)::before {
    color: transparent;
  }
  .leaf:hover .epigraph.empty :deep(.rich-field p.is-editor-empty:first-child)::before {
    color: var(--ink-faint);
  }
}
.epigraph.editable:hover {
  background: var(--hover);
}
.epigraph:focus-within {
  background: var(--sheet-sunken);
  color: var(--ink);
}

/* The contents, below the page: names and counts joined by a dotted leader, as in a book. */
.contents {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-5);
  border-top: 1px solid var(--line);
}
.contents h2 {
  margin: 0 0 var(--space-1);
  color: var(--ink-muted);
}
.hint {
  margin: 0;
  color: var(--ink-faint);
}
.rows {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.row {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin-inline: -10px;
  padding: 8px 10px;
  border-radius: var(--radius-md);
}
.row:hover {
  background: var(--nav-hover);
}
.row .title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 24px;
}
.row.scene .title {
  font-style: italic;
  color: var(--ink-muted);
}
.dots {
  flex: 1;
  min-width: var(--space-4);
  border-bottom: 1px dotted var(--line);
  transform: translateY(-4px);
}
.meta {
  flex: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}
.foot {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 32px;
}
.add {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: -10px;
  padding: 5px 10px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.add:hover,
.add[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.add + .add {
  margin-left: 0;
}
.total {
  margin-left: auto;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
@media (max-width: 699px) {
  .part-page {
    padding-inline: 16px;
  }
  .leaf {
    padding-top: calc(12 * var(--vh));
  }
  h1,
  .name {
    font: var(--type-display);
  }
  input.name {
    margin-block: calc((50px - 1.4em) / 2);
  }
}
a:focus-visible,
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.epigraph:has(:focus-visible),
input.name:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
</style>
