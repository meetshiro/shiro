<script setup lang="ts">
import { isLoose, OUTLINE_MAX_CHAPTERS, OUTLINE_MAX_SCENES } from '@shiro/ai'
import { MessageSquare, Plus, X } from 'lucide-vue-next'
import { computed, nextTick, provide, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOutlineDraftStore, type DraftChapter, type DraftScene } from '../../stores/outlineDraft'
import { useSetupCommentsStore } from '../../stores/setupComments'
import { useWorkspaceStore } from '../../stores/workspace'
import { useWaitingCards, WAITING_CARDS } from '../../composables/useWaitingCards'
import { useBoardStore } from '../../stores/board'
import IconButton from '../base/IconButton.vue'
import OutlineDraftCard from './OutlineDraftCard.vue'

// With AI's outline (docs/start-with-ai, "The outline"): Shiro's draft, the writer's to shape
// before it goes in the book. Chapters are columns and scenes cards, as on the Board. Click a name
// or a synopsis to change it; drag a card within or between chapters, or a chapter by its head;
// add scenes, chapters and parts; remove what does not fit, with a step of Undo. Alt + arrows move
// the card in focus, and the chapter whose name has the focus.
// The chat reads the outline back as it now stands, so asking Shiro for changes keeps the
// writer's own.
const { t, locale } = useI18n()
/** Ask Shiro again, on an outline the writer emptied: the sheet asks it (AiSetupDialog). */
const emit = defineEmits<{ again: [] }>()
/** In With AI, a chapter or a scene takes a comment for Shiro, in the margin beside it (3A). */
const setupComments = useSetupCommentsStore()
const draft = useOutlineDraftStore()

const workspace = useWorkspaceStore()

const inParts = computed(() => draft.chapters.some((c) => c.part))

/** A chapter's head as the book will have it: "Chapter 3" over its name (draft.headOf). */
const headOf = (c: DraftChapter) => draft.headOf(c)
/** What a chapter is called in labels: its name, or "No chapter" for scenes outside chapters. */
const nameOf = (c: DraftChapter) => (isLoose(c) ? t('board.outline.noChapter') : c.title)
/** A part's name heads its first chapter; the chapters after it in the part keep the line. */
const partStarts = (ci: number) => {
  const c = draft.chapters[ci]!
  return !!c.part && draft.chapters[ci - 1]?.part !== c.part
}

// Every scene is the Board's own card (BoardCard), as it will be once kept.
const cards = useWaitingCards()
provide(WAITING_CARDS, cards)
const board = useBoardStore()
/** A click on a card's name or synopsis changes it in place. */
function onCardClick(e: MouseEvent, c: DraftChapter, s: DraftScene) {
  const el = e.target as HTMLElement
  if (el.closest('[data-editing]')) return
  if (el.closest('.name')) void edit(s.key, 'title', s.title, c.key)
  else if (el.closest('.synopsis')) void edit(s.key, 'synopsis', s.synopsis, c.key)
}

// ---------------------------------------------------------------- editing in place

type Field = 'title' | 'synopsis' | 'chapter' | 'part'
const editing = ref<{ key: string; field: Field; chapter?: string; fresh?: boolean } | null>(null)
/**
 * What the field holds as it is typed: not reactive, and the field not bound to it, so a keystroke
 * draws nothing again. With a hundred scenes, one bound to the sheet drew every card again on each
 * key, some 50 ms a keystroke in a chapter's name.
 */
let text = ''
const root = ref<HTMLElement | null>(null)

function grow(el: Element | null) {
  if (!(el instanceof HTMLTextAreaElement)) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
function typed(e: Event) {
  const el = e.target as HTMLInputElement | HTMLTextAreaElement
  text = el.value
  grow(el)
}
async function edit(key: string, field: Field, value: string, chapter?: string, fresh = false) {
  editing.value = { key, field, ...(chapter ? { chapter } : {}), ...(fresh ? { fresh } : {}) }
  text = value
  await nextTick()
  const el = root.value?.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-editing]')
  if (!el) return
  el.value = value
  grow(el)
  el.focus()
  if (fresh) el.select()
  else el.setSelectionRange(el.value.length, el.value.length)
}
const isEditing = (key: string, field: Field) =>
  editing.value?.key === key && editing.value.field === field

/**
 * Keeps what was typed. A new scene left with neither a name nor a synopsis goes again. From a
 * field's blur, only that field's: Enter on a new scene's name has moved on to its synopsis. A
 * field left as it was writes nothing: a click to read a card would otherwise count as a change,
 * and take away the Undo of Shiro's change or of a removal.
 */
function commit(key?: string, field?: Field) {
  const e = editing.value
  if (!e || (key && (e.key !== key || e.field !== field))) return
  editing.value = null
  const v = text.trim()
  if (e.field === 'chapter') {
    const c = draft.chapters.find((x) => x.key === e.key)
    if (v && c && v !== c.title.trim() && v !== headOf(c).title) draft.renameChapter(e.key, v)
  } else if (e.field === 'part') {
    if (v && v !== e.key.trim()) draft.renamePart(e.key, v)
  } else if (e.chapter) {
    const s = sceneOf(e.chapter, e.key)
    if (e.field === 'title' && !v) {
      if (e.fresh && s && !s.synopsis.trim()) draft.removeScene(e.chapter, e.key)
      return
    }
    if (s && v !== (e.field === 'title' ? s.title : s.synopsis).trim())
      draft.editScene(e.chapter, e.key, { [e.field]: v })
  }
}
function cancel() {
  const e = editing.value
  editing.value = null
  if (e?.fresh && e.field === 'title' && e.chapter) {
    const s = sceneOf(e.chapter, e.key)
    if (s && !s.title.trim() && !s.synopsis.trim()) draft.removeScene(e.chapter, e.key)
  }
}
/**
 * After Enter or Escape the focus goes back where the field was opened from, as after a move: the
 * card, or the chapter's or the part's name; a new card let go, its chapter's + Scene.
 */
async function refocus(e: { key: string; field: Field; chapter?: string }, part?: string) {
  await nextTick()
  const r = root.value
  if (!r) return
  let el: HTMLElement | null = null
  if (e.field === 'chapter') el = r.querySelector(`[data-chapter="${e.key}"] .sc-chapter button`)
  else if (e.field === 'part') {
    const c =
      draft.chapters.find((x) => x.part === part) ?? draft.chapters.find((x) => x.part === e.key)
    el = c ? r.querySelector(`[data-chapter="${c.key}"] .sc-part`) : null
  } else if (e.chapter)
    el =
      r.querySelector(`[data-scene="${e.key}"]`) ??
      r.querySelector(`[data-chapter="${e.chapter}"] .add`)
  el?.focus()
}
/** Enter keeps a name; in a synopsis Shift+Enter is a new line. Never the sheet's own Enter. */
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    const was = editing.value
    cancel()
    if (was) void refocus(was)
  } else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    e.stopPropagation()
    const was = editing.value
    const name = text.trim()
    commit()
    // A new scene's name, then its synopsis.
    if (was?.fresh && was.field === 'title' && was.chapter && sceneOf(was.chapter, was.key))
      void edit(was.key, 'synopsis', '', was.chapter)
    else if (was) void refocus(was, name)
  }
}

const sceneOf = (chapter: string, key: string) =>
  draft.chapters.find((c) => c.key === chapter)?.scenes.find((s) => s.key === key)

function addScene(c: DraftChapter) {
  const key = draft.newScene(c.key)
  void edit(key, 'title', '', c.key, true)
}
/** A name as Shiro gives a chapter: the waiting one takes its number's when shown and kept. */
const autoName = () => {
  // Scenes outside chapters are no chapter: they take no number.
  const n = draft.chapters.filter((c) => !isLoose(c)).length + 1
  return workspace.vault?.chapterTitle(n) ?? `${t('board.newChapter')} ${n}`
}
function addChapter() {
  const last = draft.chapters.at(-1)
  // Named as Shiro names a new chapter ("Chapter 4"), its number's name until the writer names it.
  const key = draft.addChapter(autoName(), undefined, last?.part)
  void edit(
    key,
    'chapter',
    headOf(draft.chapters.find((c) => c.key === key)!).title,
    undefined,
    true,
  )
}
function addPart() {
  const parts = new Set(
    draft.chapters.flatMap((c) => (c.part ? [c.part.trim().toLowerCase()] : [])),
  )
  // A name no part has: after Part 2 was removed, "Part 3" again joined the Part 3 there.
  let n = parts.size + 1
  while (parts.has(`${t('start.outlinePage.part')} ${n}`.toLowerCase())) n++
  const part = `${t('start.outlinePage.part')} ${n}`
  draft.addChapter(autoName(), undefined, part)
  void edit(part, 'part', part, undefined, true)
}

// ---------------------------------------------------------------- moving

type Drag = { kind: 'scene'; key: string; from: string } | { kind: 'chapter'; key: string }
const dragging = ref<Drag | null>(null)
/** Where a scene would land: before card `index` of chapter `chapter`. */
const sceneAt = ref<{ chapter: string; index: number } | null>(null)
/** Where a chapter would land: before column `index`. */
const chapterAt = ref<number | null>(null)
/** The chapter whose column the pointer is over, or nearest: a chapter dropped takes its part. */
let chapterNear: string | undefined

function startScene(e: DragEvent, c: DraftChapter, s: DraftScene) {
  if (editing.value) return e.preventDefault()
  dragging.value = { kind: 'scene', key: s.key, from: c.key }
  e.dataTransfer?.setData('text/plain', s.title)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function startChapter(e: DragEvent, c: DraftChapter) {
  if (editing.value) return e.preventDefault()
  dragging.value = { kind: 'chapter', key: c.key }
  e.dataTransfer?.setData('text/plain', c.title)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function end() {
  dragging.value = null
  sceneAt.value = null
  chapterAt.value = null
  chapterNear = undefined
}

/** Before which of these elements the pointer is, along `axis`. */
function slot(els: Element[], at: number, axis: 'x' | 'y') {
  const i = els.findIndex((el) => {
    const r = el.getBoundingClientRect()
    return axis === 'y' ? at < r.top + r.height / 2 : at < r.left + r.width / 2
  })
  return i < 0 ? els.length : i
}
function overColumn(e: DragEvent, c: DraftChapter, col: HTMLElement) {
  const d = dragging.value
  if (!d) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  if (d.kind === 'scene') {
    const cards = [...col.querySelectorAll('[data-scene]')]
    sceneAt.value = { chapter: c.key, index: slot(cards, e.clientY, 'y') }
  }
}
function overColumns(e: DragEvent) {
  const d = dragging.value
  if (d?.kind !== 'chapter' || !root.value) return
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  const cols = [...root.value.querySelectorAll<HTMLElement>('[data-chapter]')]
  chapterAt.value = slot(cols, e.clientX, 'x')
  // Either side of the place, the column nearer the pointer: its part is the one it joins.
  let best = Infinity
  chapterNear = undefined
  for (const col of cols) {
    if (!col.dataset.chapter) continue
    const r = col.getBoundingClientRect()
    const d = Math.abs(e.clientX - (r.left + r.width / 2))
    if (d < best) [best, chapterNear] = [d, col.dataset.chapter]
  }
}
function drop() {
  const d = dragging.value
  if (d?.kind === 'scene' && sceneAt.value) {
    const { chapter, index } = sceneAt.value
    const from = draft.chapters.find((c) => c.key === d.from)
    const was = from?.scenes.findIndex((s) => s.key === d.key) ?? -1
    // Counted without the card itself, when it moves down its own chapter.
    draft.moveScene(d.key, chapter, d.from === chapter && was < index ? index - 1 : index)
  } else if (d?.kind === 'chapter' && chapterAt.value !== null) {
    const was = draft.chapters.findIndex((c) => c.key === d.key)
    const index = chapterAt.value
    draft.moveChapter(d.key, was < index ? index - 1 : index, chapterNear)
  }
  end()
}

/** Alt + arrows move the card in focus: up and down its chapter, or into the next one. */
async function moveByKey(e: KeyboardEvent, ci: number, si: number, s: DraftScene) {
  const c = draft.chapters[ci]!
  let to: { chapter: string; index: number } | null = null
  if (e.key === 'ArrowUp' && si > 0) to = { chapter: c.key, index: si - 1 }
  else if (e.key === 'ArrowDown' && si < c.scenes.length - 1) to = { chapter: c.key, index: si + 1 }
  else if (e.key === 'ArrowLeft' && ci > 0) {
    const p = draft.chapters[ci - 1]!
    to = { chapter: p.key, index: Math.min(si, p.scenes.length) }
  } else if (e.key === 'ArrowRight' && ci < draft.chapters.length - 1) {
    const n = draft.chapters[ci + 1]!
    to = { chapter: n.key, index: Math.min(si, n.scenes.length) }
  }
  if (!to) return
  e.preventDefault()
  draft.moveScene(s.key, to.chapter, to.index)
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-scene="${s.key}"]`)?.focus()
}
function onCardKey(e: KeyboardEvent, ci: number, si: number, c: DraftChapter, s: DraftScene) {
  if (e.target !== e.currentTarget) return
  if (e.altKey && e.key.startsWith('Arrow')) return void moveByKey(e, ci, si, s)
  if (e.key === 'Enter') {
    e.preventDefault()
    e.stopPropagation()
    void edit(s.key, 'title', s.title, c.key)
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault()
    void removeScene(c, s, true)
  }
}
/** Alt + Left or Right on a chapter's name moves the chapter, its name keeping the focus. */
async function onChapterKey(e: KeyboardEvent, c: DraftChapter) {
  if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  e.preventDefault()
  draft.stepChapter(c.key, e.key === 'ArrowLeft' ? -1 : 1)
  await nextTick()
  root.value?.querySelector<HTMLElement>(`[data-chapter="${c.key}"] .sc-chapter button`)?.focus()
}

// ---------------------------------------------------------------- removing, with a step of Undo

/** What the last removal took, said for screen readers as it is made. */
const said = ref('')
/**
 * Takes a card out. From the keyboard, the focus goes to the card after it, else the one before,
 * else its chapter's + Scene: never lost with the card.
 */
async function removeScene(c: DraftChapter, s: DraftScene, keyboard: boolean) {
  const si = c.scenes.indexOf(s)
  draft.remove(c.key, s.key)
  said.value = t('start.outlinePage.removed', {
    title: s.title || t('start.outlinePage.sceneName'),
  })
  if (!keyboard) return
  await nextTick()
  const col = root.value?.querySelector(`[data-chapter="${c.key}"]`)
  const left = [...(col?.querySelectorAll<HTMLElement>('[data-scene]') ?? [])]
  ;(left[si] ?? left[si - 1] ?? col?.querySelector<HTMLElement>('.add'))?.focus()
}
/** Takes a chapter out; from the keyboard, the focus goes to the next chapter's name, or one near. */
async function removeChapter(e: MouseEvent, c: DraftChapter, ci: number) {
  draft.remove(c.key)
  said.value = t('start.outlinePage.removed', { title: nameOf(c) })
  // A click from the keyboard has no pointer behind it.
  if (e.detail) return
  await nextTick()
  const names = [...(root.value?.querySelectorAll<HTMLElement>('.sc-chapter button') ?? [])]
  ;(names[ci] ?? names[ci - 1] ?? root.value?.querySelector<HTMLElement>('.adds .add'))?.focus()
}
/** Puts back what was removed, and the focus on it. */
async function undoRemove() {
  const r = draft.removed
  if (!r) return
  draft.undoRemove()
  said.value = ''
  await nextTick()
  const at = r.scene
    ? `[data-scene="${r.scene}"]`
    : `[data-chapter="${r.chapter}"] .sc-chapter button`
  root.value?.querySelector<HTMLElement>(at)?.focus()
}
/**
 * Everything a chapter's column is drawn from, for `v-memo`: while it is the same, the column and
 * its cards are not drawn again. The chapter and its scenes are new objects whenever they change.
 */
function drawnWith(c: DraftChapter, ci: number): unknown[] {
  const e = editing.value
  const d = dragging.value
  const r = draft.removed
  const head = headOf(c)
  return [
    c,
    ci,
    inParts.value,
    draft.chapters[ci - 1]?.part,
    e && (e.key === c.key || e.chapter === c.key || e.key === c.part) ? e : null,
    d && (d.key === c.key || (d.kind === 'scene' && d.from === c.key)) ? d : null,
    sceneAt.value?.chapter === c.key ? sceneAt.value.index : -1,
    chapterAt.value === ci,
    r && (r.chapter === c.key || (!r.scene && r.index === ci)) ? r : null,
    said.value,
    head.title,
    head.label,
    cards.look.value,
    setupComments.on,
    board.face,
    locale.value,
  ]
}
/** The removed card's place in this chapter, for the line that says so and offers Undo. */
const removedAt = (c: DraftChapter, si: number) =>
  !!draft.removed?.scene && draft.removed.chapter === c.key && draft.removed.index === si
/** The removed chapter's place among the chapters. */
const removedChapterAt = (ci: number) =>
  !!draft.removed && !draft.removed.scene && draft.removed.index === ci
</script>

<template>
  <div
    ref="root"
    class="sc-columns outline-editor"
    :class="{ moving: !!dragging }"
    :data-comment-at="setupComments.on ? 'o' : undefined"
    :inert="setupComments.outlineBusy"
    :aria-busy="setupComments.outlineBusy"
    role="list"
    data-testid="setting-up-outline"
    @dragover="overColumns"
    @drop.prevent="drop"
  >
    <!-- A chapter is drawn again only when what it shows changes (`drawnWith`): a change to
         another chapter, or a keystroke, leaves its column and its cards as they are. -->
    <!-- eslint-disable-next-line vue/no-useless-template-attributes -- the compiler memoizes a template v-for -->
    <template v-for="(c, ci) in draft.chapters" :key="c.key" v-memo="drawnWith(c, ci)">
      <!-- A chapter just removed: where it was, said quietly, with Undo until the next change. -->
      <section
        v-if="removedChapterAt(ci)"
        class="sc-column removed-column"
        role="listitem"
        data-testid="draft-removed"
      >
        <p class="removed">
          {{ said
          }}<button type="button" class="link" data-testid="draft-undo-remove" @click="undoRemove">
            {{ t('start.outlinePage.undo') }}
          </button>
        </p>
      </section>
      <section
        class="sc-column"
        :class="{
          'drop-before': chapterAt === ci,
          held: dragging?.kind === 'chapter' && dragging.key === c.key,
        }"
        role="listitem"
        :aria-label="
          [headOf(c).label, headOf(c).title || nameOf(c), c.part].filter(Boolean).join(', ')
        "
        :data-chapter="c.key"
        data-testid="draft-column"
        @dragover="overColumn($event, c, $event.currentTarget as HTMLElement)"
      >
        <!-- Scenes outside chapters stay first, as in the book: their head does not drag. -->
        <header
          class="sc-head"
          :data-comment-at="setupComments.on ? `o:c:${c.key}` : undefined"
          :draggable="
            !isLoose(c) && !isEditing(c.key, 'chapter') && !isEditing(c.part ?? '', 'part')
          "
          :title="t(isLoose(c) ? 'start.outlinePage.nameChapter' : 'start.outlinePage.dragChapter')"
          @dragstart="startChapter($event, c)"
          @dragend="end"
        >
          <template v-if="inParts">
            <input
              v-if="c.part && isEditing(c.part, 'part') && partStarts(ci)"
              class="field part"
              data-editing
              :aria-label="t('start.outlinePage.partName')"
              @input="typed"
              @keydown="onKey"
              @blur="commit(c.part, 'part')"
            />
            <button
              v-else-if="partStarts(ci)"
              type="button"
              class="sc-part text"
              data-testid="draft-part"
              @click="edit(c.part!, 'part', c.part!)"
            >
              {{ c.part }}
            </button>
            <span v-else class="sc-part" aria-hidden="true">&nbsp;</span>
          </template>
          <span v-if="headOf(c).label" class="sc-number" data-testid="draft-chapter-number">{{
            headOf(c).label
          }}</span>
          <div class="sc-row">
            <input
              v-if="isEditing(c.key, 'chapter')"
              class="field chapter"
              data-editing
              :aria-label="t('start.outlinePage.chapterName')"
              :placeholder="t('start.outlinePage.chapterName')"
              @input="typed"
              @keydown="onKey"
              @blur="commit(c.key, 'chapter')"
            />
            <!-- No chapter: said so, muted; a name typed here makes it one. -->
            <h2 v-else class="sc-chapter">
              <button
                type="button"
                class="text"
                :class="{ none: isLoose(c) }"
                :aria-description="isLoose(c) ? undefined : t('start.outlinePage.chapterKeys')"
                data-testid="draft-chapter-title"
                @click="edit(c.key, 'chapter', headOf(c).title)"
                @keydown="onChapterKey($event, c)"
              >
                {{ isLoose(c) ? nameOf(c) : headOf(c).title }}
              </button>
            </h2>
            <IconButton
              v-if="setupComments.on"
              class="remove"
              :label="t('start.comments.onChapter', { title: nameOf(c) })"
              :size="26"
              data-testid="draft-chapter-comment"
              @click="setupComments.start({ kind: 'outline', chapter: c.key })"
            >
              <MessageSquare :size="14" aria-hidden="true" />
            </IconButton>
            <IconButton
              class="remove"
              :label="t('board.outline.discardChapter', { title: nameOf(c) })"
              :size="26"
              data-testid="draft-dismiss"
              @click="removeChapter($event, c, ci)"
            >
              <X :size="15" aria-hidden="true" />
            </IconButton>
          </div>
        </header>

        <template v-for="(s, si) in c.scenes" :key="s.key">
          <p v-if="removedAt(c, si)" class="removed" data-testid="draft-removed">
            {{ said
            }}<button
              type="button"
              class="link"
              data-testid="draft-undo-remove"
              @click="undoRemove"
            >
              {{ t('start.outlinePage.undo') }}
            </button>
          </p>
          <div
            v-if="sceneAt?.chapter === c.key && sceneAt.index === si"
            class="drop-line"
            aria-hidden="true"
          />
          <div
            class="draft-slot"
            :class="{ held: dragging?.kind === 'scene' && dragging.key === s.key }"
            tabindex="0"
            :draggable="!isEditing(s.key, 'title') && !isEditing(s.key, 'synopsis')"
            :data-scene="s.key"
            :data-comment-at="setupComments.on ? `o:s:${s.key}` : undefined"
            :aria-label="s.title"
            :aria-description="t('start.outlinePage.cardKeys')"
            data-testid="draft-scene"
            @dragstart="startScene($event, c, s)"
            @dragend="end"
            @keydown="onCardKey($event, ci, si, c, s)"
            @click="onCardClick($event, c, s)"
          >
            <!-- The Board's own card, as the scene will be once kept: its name and synopsis change
                 in place on a click (docs/start-with-ai, "The outline"). -->
            <OutlineDraftCard
              :scene="s"
              :untitled="t('start.outlinePage.sceneName')"
              :face="board.face"
            >
              <template v-if="isEditing(s.key, 'title')" #name>
                <textarea
                  class="field name-field"
                  rows="1"
                  data-editing
                  :placeholder="t('start.outlinePage.sceneName')"
                  :aria-label="t('start.outlinePage.sceneName')"
                  @input="typed"
                  @keydown="onKey"
                  @blur="commit(s.key, 'title')"
                />
              </template>
              <template v-if="isEditing(s.key, 'synopsis')" #synopsis>
                <textarea
                  class="field synopsis-field"
                  rows="1"
                  data-editing
                  :placeholder="t('start.outlinePage.synopsis')"
                  :aria-label="t('start.outlinePage.synopsis')"
                  @input="typed"
                  @keydown="onKey"
                  @blur="commit(s.key, 'synopsis')"
                />
              </template>
              <template v-else-if="!s.synopsis.trim()" #synopsis>
                <button
                  v-if="!isEditing(s.key, 'title')"
                  type="button"
                  class="text empty add-synopsis"
                  data-testid="draft-add-synopsis"
                  @click.stop="edit(s.key, 'synopsis', '', c.key)"
                >
                  {{ t('start.outlinePage.addSynopsis') }}
                </button>
              </template>
            </OutlineDraftCard>
            <IconButton
              v-if="setupComments.on"
              class="remove card-comment"
              :label="t('start.comments.onScene', { title: s.title })"
              :size="24"
              data-testid="draft-scene-comment"
              @click.stop="setupComments.start({ kind: 'outline', chapter: c.key, scene: s.key })"
            >
              <MessageSquare :size="13" aria-hidden="true" />
            </IconButton>
            <IconButton
              class="remove card-remove"
              :label="t('board.outline.discardScene', { title: s.title })"
              :size="24"
              data-testid="draft-scene-remove"
              @click.stop="removeScene(c, s, !$event.detail)"
            >
              <X :size="14" aria-hidden="true" />
            </IconButton>
          </div>
        </template>
        <p v-if="removedAt(c, c.scenes.length)" class="removed" data-testid="draft-removed">
          {{ said
          }}<button type="button" class="link" data-testid="draft-undo-remove" @click="undoRemove">
            {{ t('start.outlinePage.undo') }}
          </button>
        </p>
        <div
          v-if="sceneAt?.chapter === c.key && sceneAt.index === c.scenes.length"
          class="drop-line"
          aria-hidden="true"
        />
        <button
          v-if="c.scenes.length < OUTLINE_MAX_SCENES"
          type="button"
          class="add"
          :aria-label="t('board.newSceneIn', { chapter: nameOf(c) })"
          data-testid="draft-add-scene"
          @click="addScene(c)"
        >
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newScene') }}
        </button>
      </section>
    </template>
    <section
      v-if="removedChapterAt(draft.chapters.length)"
      class="sc-column removed-column"
      role="listitem"
      data-testid="draft-removed"
    >
      <p class="removed">
        {{ said
        }}<button type="button" class="link" data-testid="draft-undo-remove" @click="undoRemove">
          {{ t('start.outlinePage.undo') }}
        </button>
      </p>
    </section>

    <div
      class="sc-column adds"
      :class="{ 'drop-before': chapterAt === draft.chapters.length }"
      data-chapter
    >
      <template v-if="draft.chapters.length < OUTLINE_MAX_CHAPTERS">
        <button type="button" class="add" data-testid="draft-add-chapter" @click="addChapter">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('board.newChapter') }}
        </button>
        <button type="button" class="add quiet" data-testid="draft-add-part" @click="addPart">
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('start.outlinePage.part')
          }}
        </button>
      </template>
      <!-- Emptied by the writer: built by hand from here, or written again when they ask. -->
      <template v-if="!draft.chapters.length">
        <p class="empty-line" data-testid="draft-empty">{{ t('start.outlinePage.empty') }}</p>
        <button
          type="button"
          class="add quiet"
          data-testid="draft-ask-again"
          @click="emit('again')"
        >
          {{ t('start.outlinePage.askAgain') }}
        </button>
      </template>
      <!-- What a removal took, read out as it is made; Undo sits where it was. -->
      <p class="sr-only" role="status">{{ draft.removed ? said : '' }}</p>
    </div>
  </div>
</template>

<style scoped src="./sheetColumns.css"></style>
<style scoped>
/* Names and synopses read as text, and change in place on a click. */
.text {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  cursor: text;
}
.sc-chapter .text {
  font: inherit;
  color: inherit;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
/* No chapter: said in a fainter ink, the way the Board says scenes outside chapters. */
.sc-chapter .text.none {
  color: var(--ink-faint);
}
.sc-part.text {
  width: auto;
  max-width: 100%;
  align-self: flex-start;
}
.text.empty {
  color: var(--ink-faint);
  opacity: 0;
  transition: opacity var(--dur-press) var(--ease);
}
.draft-slot:hover .text.empty,
.draft-slot:focus-within .text.empty {
  opacity: 1;
}
.text:hover:not(.empty) {
  text-decoration: underline;
  text-decoration-color: var(--line);
  text-underline-offset: 3px;
}
.field {
  display: block;
  width: 100%;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: none;
  outline: none;
  resize: none;
  overflow: hidden;
  box-shadow: 0 1.5px 0 var(--focus);
}
.field.chapter {
  flex: 1;
  min-width: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
}
.field.part {
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.field::placeholder {
  color: var(--ink-faint);
}
/* Held by the head, a chapter moves: its head says so. */
.sc-head[draggable='true'] {
  cursor: grab;
}
/* The card is the Board's (BoardCard); the slot around it holds, drags and focuses it. */
.draft-slot {
  position: relative;
  border-radius: 10px;
  outline: none;
}
.draft-slot:focus-visible {
  box-shadow: 0 0 0 2px var(--focus);
}
.draft-slot[draggable='true'] {
  cursor: grab;
}
.draft-slot :deep(.name),
.draft-slot :deep(.synopsis) {
  cursor: text;
}
/* In place, the name and synopsis keep the card's own type. */
.name-field {
  flex: 1;
  min-width: 0;
  font: inherit;
  color: inherit;
}
.synopsis-field {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.card-remove {
  z-index: 1;
}
.add-synopsis {
  font: var(--type-ui-caption);
}
.held {
  opacity: 0.4;
}
.remove {
  flex: none;
  opacity: 0;
  transition: opacity var(--dur-press) var(--ease);
}
.sc-head:hover .remove,
.sc-head:focus-within .remove,
.draft-slot:hover .remove,
.draft-slot:focus-within .remove {
  opacity: 1;
}
.card-remove {
  position: absolute;
  top: 6px;
  right: 6px;
}
.card-comment {
  position: absolute;
  z-index: 1;
  top: 6px;
  right: 32px;
}
.draft-slot :deep(.title) {
  padding-right: 18px;
}
/* A commented card: ringed in ochre, as its comment's tie is. */
.draft-slot[data-commented] {
  box-shadow: 0 0 0 1.5px var(--label-ochre);
}
@media (hover: none) {
  .remove,
  .text.empty {
    opacity: 1;
  }
}
.outline-editor.moving .remove {
  opacity: 0;
}
.drop-line {
  height: 2px;
  margin: -6px 2px;
  border-radius: 2px;
  background: var(--focus);
}
.drop-before::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -8px;
  width: 2px;
  border-radius: 2px;
  background: var(--focus);
}
.add {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 40px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--line);
  color: var(--ink-faint);
  font: var(--type-ui-body-strong);
  cursor: pointer;
}
.add:hover {
  background: var(--hover);
  color: var(--ink);
}
/* What a removal took, where it was, quiet, with Undo until the next change. */
.removed {
  margin: 0;
  padding: 6px 2px;
  font: var(--type-ui-caption);
  color: var(--ink-muted);
}
.removed .link {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  color: var(--ink);
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.removed .link:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: 2px;
}
.removed-column {
  min-height: 0;
  padding-top: 12px;
}
.empty-line {
  margin: 4px 2px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
/* + Chapter on the chapters' heads' line, + Part under it. */
.adds {
  min-height: 0;
  gap: 4px;
  padding-top: 6px;
}
.adds > .add:first-child {
  height: 36px;
}
.add.quiet {
  box-shadow: none;
  height: 32px;
  font: var(--type-ui-body);
}
</style>
