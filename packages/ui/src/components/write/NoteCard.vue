<script setup lang="ts">
import type { BinderNode } from '@shiro/core'
import { MoreHorizontal } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'
import NoteCardText from './NoteCardText.vue'
import { excerptOf, titleFrom } from './noteText'

// A note linked to the scene, as a quiet row in the drawer: its title, then a line of its text.
// Clicked, it opens in place into a small editor (title, and the text in the serif, formatted as
// Write shows it) and the scene stays in the editor;
// what is typed is saved a moment after typing stops and when the card is left. A note open in
// Write or beside the text is edited there, so its card opens it instead.
const props = defineProps<{
  note: BinderNode
  /** The scene the drawer covers, for "Unlink from this scene". */
  scene: string | null
  /** Open in Write or beside: the card does not edit it too. */
  openElsewhere: boolean
  pinned: boolean
}>()
const emit = defineEmits<{
  tab: [id: string]
  pin: [id: string | null]
  links: [id: string]
  unlink: [id: string]
  trash: [id: string]
  say: [text: string]
}>()
const editing = defineModel<boolean>('editing', { default: false })
const { t } = useI18n()
const workspace = useWorkspaceStore()

const title = ref('')
const shown = computed(() => {
  void workspace.version
  return workspace.vault?.bodyOf(props.note.id) ?? ''
})
const excerpt = computed(() => excerptOf(shown.value, 240, label.value))
// The vault renames a note in place: read the version to see the new title.
const label = computed(() => {
  void workspace.version
  return props.note.title || t('notes.untitled')
})

const card = ref<HTMLElement>()
const titleEl = ref<HTMLInputElement>()
const text = ref<InstanceType<typeof NoteCardText>>()
/** Where the keys go once the card opens; null while it is closed. */
const focusAt = ref<'title' | 'body' | null>(null)

async function start(focus: 'title' | 'body' = 'body') {
  if (props.openElsewhere) {
    emit('tab', props.note.id)
    editing.value = false
    return
  }
  if (!workspace.vault) return
  // A note still named "Untitled note" shows an empty title: its first line names it.
  title.value = props.note.title === t('notes.untitled') ? '' : props.note.title
  // The text takes the keys itself once its editor is made (NoteCardText reads the file first).
  focusAt.value = focus
  editing.value = true
  if (focus === 'title') {
    await nextTick()
    titleEl.value?.focus()
  }
}
watch(
  editing,
  (on, was) => {
    // Opened from outside (a new note from the drawer's +): the text takes the keys.
    if (on && !was && focusAt.value === null) void start('body')
    if (!on) focusAt.value = null
  },
  { immediate: true },
)
// Opened in Write or beside meanwhile (from the card's own menu): edited there, not here too.
watch(
  () => props.openElsewhere,
  (there) => there && void finish(),
)

let timer: ReturnType<typeof setTimeout> | undefined
let saving: Promise<void> = Promise.resolve()
/** The title is saved a moment after typing stops, as the text is (NoteCardText). */
function onTitleInput() {
  clearTimeout(timer)
  timer = setTimeout(() => void save(), 800)
}
/** Saves the text, then the title; one save at a time, in order. */
function save() {
  clearTimeout(timer)
  // Read now: by the time this save runs, a card closing has no editor left to ask.
  const md = text.value?.markdown() ?? null
  const flush = text.value?.flush()
  saving = saving.then(async () => {
    await flush
    const v = workspace.vault
    if (!v?.node(props.note.id)) return
    // A note left without a title takes its first line.
    const named = title.value.trim() || titleFrom(md ?? v.bodyOf(props.note.id))
    if (!named && !props.note.title) return
    if (named && named !== props.note.title) await workspace.renameDoc(props.note.id, named)
    workspace.touch()
  })
  return saving
}
async function finish() {
  if (!editing.value) return
  // Typed without a title: a short first line is the title, and the text starts after it.
  const md = text.value?.markdown() ?? null
  if (!title.value.trim() && md?.trim()) {
    const [first = '', ...rest] = md.trimStart().split('\n')
    if (first.trim() && titleFrom(first) === first.trim()) {
      title.value = first.trim()
      text.value?.replace(rest.join('\n').trimStart())
    }
  }
  await save()
  editing.value = false
}
/**
 * Leaving the card ends the editing. Looked at once the focus has landed: the face that was clicked
 * goes as the editor comes, and the focus moves into the editor once its text is read. The text's own
 * popovers (a footnote, a link, a menu of words) are drawn over the page, outside the card: the
 * focus going there stays in the card's editing, and comes back to the text when they close.
 */
function onFocusOut() {
  setTimeout(() => {
    const now = document.activeElement
    if (card.value?.contains(now)) return
    // The face clicked is gone and the text is still being read: the keys are on the page only
    // until its editor takes them.
    if ((!now || now === document.body) && text.value?.loading()) return
    const app = card.value?.closest('body > *')
    if (now && now !== document.body && app && !app.contains(now)) return
    void finish()
  }, 0)
}
/**
 * Escape closes the card, heard before the text hears it: the editor has an Escape of its own
 * (selecting the block the caret is in). But while a menu in the text is open (commands, links,
 * people), that Escape is the menu's.
 */
async function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || text.value?.menuOpen()) return
  e.stopPropagation()
  await finish()
  await nextTick()
  card.value?.querySelector<HTMLElement>('.face')?.focus()
}
function onTitleKey(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault()
    card.value?.querySelector<HTMLElement>('[data-testid="note-card-body"]')?.focus()
  }
}
onBeforeUnmount(() => {
  if (editing.value) void save()
})
defineExpose({ start, save })
</script>

<template>
  <article
    ref="card"
    class="note-card"
    :class="{ editing }"
    :data-note="note.id"
    data-testid="note-card"
    @focusout="onFocusOut"
    @keydown.capture="onKey"
  >
    <template v-if="editing">
      <input
        ref="titleEl"
        v-model="title"
        class="title-in"
        :aria-label="t('notes.noteName')"
        :placeholder="t('notes.untitled')"
        data-testid="note-card-title"
        @input="onTitleInput"
        @keydown="onTitleKey"
      />
      <NoteCardText :id="note.id" ref="text" :title="label" :focus="focusAt === 'body'" />
    </template>
    <button
      v-else
      type="button"
      class="face"
      :aria-label="openElsewhere ? label : t('notes.edit', { title: label })"
      data-testid="note-card-face"
      @click="start()"
    >
      <span class="title">{{ label }}</span>
      <span v-if="excerpt" class="excerpt">{{ excerpt }}</span>
    </button>
    <DropdownMenuRoot>
      <DropdownMenuTrigger
        class="more"
        :aria-label="t('notes.options', { title: label })"
        :title="t('notes.options', { title: label })"
      >
        <MoreHorizontal :size="14" :stroke-width="1.8" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
          <DropdownMenuItem
            class="shiro-menu-item"
            data-testid="note-card-tab"
            @select="emit('tab', note.id)"
            >{{ t('notes.openInTab') }}</DropdownMenuItem
          >
          <DropdownMenuItem
            class="shiro-menu-item"
            @select="emit('pin', pinned ? null : note.id)"
            >{{ pinned ? t('notes.unpin') : t('notes.pin') }}</DropdownMenuItem
          >
          <DropdownMenuItem class="shiro-menu-item" @select="emit('links', note.id)">{{
            t('notes.links')
          }}</DropdownMenuItem>
          <DropdownMenuItem
            v-if="scene"
            class="shiro-menu-item"
            data-testid="note-card-unlink"
            @select="emit('unlink', note.id)"
            >{{ t('notes.unlinkScene') }}</DropdownMenuItem
          >
          <DropdownMenuSeparator class="shiro-menu-sep" />
          <DropdownMenuItem class="shiro-menu-item" @select="emit('trash', note.id)">{{
            t('notes.trash')
          }}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </article>
</template>

<style scoped>
.note-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  border-radius: var(--radius-md);
}
.note-card:hover:not(.editing) {
  background: var(--hover);
}
.note-card.editing {
  padding: 8px 8px 6px;
  background: var(--sheet-sunken);
}
.face {
  display: flex;
  flex-direction: column;
  gap: 1px;
  width: 100%;
  min-width: 0;
  padding: 6px 32px 6px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: text;
}
.face:focus-visible {
  outline: 2px solid var(--focus);
}
.title,
.title-in {
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.title,
.excerpt {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.excerpt {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.title-in {
  width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  outline: none;
}
.title-in {
  padding-right: 26px;
}
.title-in::placeholder {
  color: var(--ink-faint);
}
.more {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-faint);
  opacity: 0;
}
.note-card:hover .more,
.note-card:focus-within .more,
.more[data-state='open'] {
  opacity: 1;
}
.more:hover {
  color: var(--ink);
  background: var(--hover);
}
.more:focus-visible {
  opacity: 1;
  outline: 2px solid var(--focus);
}
</style>
