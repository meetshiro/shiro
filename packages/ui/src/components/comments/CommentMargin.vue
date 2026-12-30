<script setup lang="ts">
import { plainMarkdown, type Comment } from '@shiro/core'
import { commentsInOrder } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { MessageSquare, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DRAFT_ANCHOR, useCommentsStore } from '../../stores/comments'
import { useCommentWritersStore } from '../../stores/commentWriters'
import { useUiStore } from '../../stores/ui'
import { pageRect } from '../../uiZoom'
import IconButton from '../base/IconButton.vue'
import CommentCard from './CommentCard.vue'
import CommentDraft from './CommentDraft.vue'

// Comments beside the text in Write (handoff, comments in the margin). Where the sheet has room to
// the right of the text, each thread sits in the margin level with its passage, as a note pencilled
// beside a proof: one or two lines until it is opened, then the whole thread in place, the notes
// around it moving aside. Where there is no room (a narrow window, a phone, Focus mode), a small
// count marks the line in the margin and the thread opens in a card under its passage. A comment
// being written shows the same way, with the caret in it.
const props = defineProps<{
  editor: Editor
  /** The scenes this editor holds. */
  docs: string[]
  /** Bumped when the text or its layout changes, so the notes follow their passages. */
  tick: number
}>()
const emit = defineEmits<{ back: [] }>()
const { t } = useI18n()
const comments = useCommentsStore()
const writers = useCommentWritersStore()
const ui = useUiStore()

/** Room kept between the text and the notes, and between two notes. */
const GAP = 24
const SPACE = 8
/** Notes need this much room beside the text; less, and the margin shows counts instead. */
const MIN_ROOM = 200
const MAX_WIDTH = 300

const root = ref<HTMLElement>()
/** The width the margin has beside the text, measured. */
const room = ref(0)
const wide = computed(() => room.value >= MIN_ROOM && !ui.focus)
const width = computed(() => Math.min(MAX_WIDTH, room.value - GAP))

const key = Symbol('margin')
watch(
  () => props.docs,
  (docs) => comments.showMargin(key, docs),
  { immediate: true },
)
onBeforeUnmount(() => comments.showMargin(key, null))

const drafting = computed(() => {
  const d = comments.draft
  return !!d && props.docs.includes(d.doc)
})

interface Spot {
  id: string
  /** Where the passage starts and ends, down the editor's box. */
  top: number
  bottom: number
  /** The horizontal start of the passage, for the card under it. */
  left: number
}
const spots = ref<Spot[]>([])
const byId = computed(() => new Map(comments.list.map((c) => [c.id, c])))

function measureRoom() {
  const host = root.value?.parentElement
  const col = host && scroller(host)
  if (!host || !col) return void (room.value = 0)
  // The scrolling column keeps a strip at its right for the scrollbar.
  room.value = Math.max(0, pageRect(col).right - 14 - pageRect(host).right)
}
function scroller(from: HTMLElement): HTMLElement | null {
  for (let n = from.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY
    if (y === 'auto' || y === 'scroll') return n
  }
  return null
}
/** Where every anchored comment's passage is now. */
function place() {
  const host = root.value?.parentElement
  const view = props.editor.view
  if (!host || !view || view.isDestroyed) return
  const base = pageRect(host)
  const next: Spot[] = []
  const ids = commentsInOrder(view.state)
  for (const { id, range } of ids) {
    if (!range || (id !== DRAFT_ANCHOR && !byId.value.get(id))) continue
    try {
      const a = pageRect(view.coordsAtPos(range.from))
      const b = pageRect(view.coordsAtPos(range.to))
      next.push({
        id,
        top: a.top - base.top,
        bottom: b.bottom - base.top,
        left: a.left - base.left,
      })
    } catch {
      // A position past the end of a text being replaced: placed on the next pass.
    }
  }
  // The passage of a comment being written not found by its words (spaces at its edges, say):
  // the form goes where the selection is, so it always shows.
  if (drafting.value && !next.some((s) => s.id === DRAFT_ANCHOR)) {
    try {
      const { from, to } = view.state.selection
      const a = pageRect(view.coordsAtPos(from))
      const b = pageRect(view.coordsAtPos(to))
      const top = a.top - base.top
      const at = next.findIndex((s) => s.top > top)
      const spot = { id: DRAFT_ANCHOR, top, bottom: b.bottom - base.top, left: a.left - base.left }
      next.splice(at < 0 ? next.length : at, 0, spot)
    } catch {
      // No selection to place it by: the next pass finds one.
    }
  }
  spots.value = next
}

// The notes in the margin: each wants to sit level with its passage; the open one (or the one
// being written) gets its place and the others move aside, those above it upward, those below it
// downward, never overlapping.
const heights = ref(new Map<string, number>())
const tops = computed(() => {
  const list = spots.value.filter((s) => s.id !== DRAFT_ANCHOR || drafting.value)
  const h = (id: string) => heights.value.get(id) ?? 44
  const out = list.map((s) => s.top)
  const focus = drafting.value ? DRAFT_ANCHOR : comments.active
  const k = list.findIndex((s) => s.id === focus)
  const down = (from: number) => {
    for (let i = Math.max(1, from); i < list.length; i++)
      out[i] = Math.max(out[i]!, out[i - 1]! + h(list[i - 1]!.id) + SPACE)
  }
  if (k < 0) down(1)
  else {
    down(k + 1)
    for (let i = k - 1; i >= 0; i--)
      out[i] = Math.min(out[i]!, out[i + 1]! - h(list[i]!.id) - SPACE)
    if (out[0]! < 0) {
      out[0] = 0
      down(1)
    }
  }
  return new Map(list.map((s, i) => [s.id, out[i]!]))
})

// Each note's height, as it renders: opening a thread or a reply box moves the ones below it.
const sizes = new ResizeObserver((entries) => {
  const next = new Map(heights.value)
  let changed = false
  for (const e of entries) {
    const id = (e.target as HTMLElement).dataset.note
    const hgt = (e.target as HTMLElement).offsetHeight
    if (id && next.get(id) !== hgt) {
      next.set(id, hgt)
      changed = true
    }
  }
  if (changed) heights.value = next
})
function observe(el: unknown) {
  if (el instanceof HTMLElement) sizes.observe(el)
}

// In the narrow margin: one count per line, and the card under the passage.
const pins = computed(() => {
  const groups: { top: number; ids: string[] }[] = []
  for (const s of spots.value) {
    if (s.id === DRAFT_ANCHOR) continue
    const last = groups.at(-1)
    if (last && Math.abs(last.top - s.top) < 18) last.ids.push(s.id)
    else groups.push({ top: s.top, ids: [s.id] })
  }
  return groups
})
const openGroup = computed(() =>
  comments.active ? (pins.value.find((g) => g.ids.includes(comments.active!)) ?? null) : null,
)
const cardSpot = computed(() => {
  const id = drafting.value ? DRAFT_ANCHOR : (openGroup.value?.ids.at(-1) ?? null)
  return id ? (spots.value.find((s) => s.id === id) ?? null) : null
})
const cardThreads = computed(() =>
  drafting.value
    ? []
    : (openGroup.value?.ids.map((id) => byId.value.get(id)).filter((c): c is Comment => !!c) ?? []),
)

function open(id: string) {
  comments.active = comments.active === id ? null : id
}
function close() {
  comments.active = null
  emit('back')
}
/**
 * A comment written: beside the text it stays open; over the text, the card goes, unless it asked
 * Shiro, whose answer comes in under it.
 */
function written(asked?: boolean) {
  if (!wide.value && !asked) comments.active = null
  emit('back')
}
// The open thread's passage shows which words it is about, and so does a note under the pointer.
function hover(id: string | null) {
  const host = root.value?.parentElement
  host?.querySelectorAll('.comment-mark.hover').forEach((m) => m.classList.remove('hover'))
  if (id)
    host
      ?.querySelectorAll(`[data-comment="${CSS.escape(id)}"]`)
      .forEach((m) => m.classList.add('hover'))
}
/** Escape in a thread: closed, and back to the text. */
function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented) return
  e.preventDefault()
  close()
}
/** A click in the text, away from the card under a passage, closes it. */
function onDown(e: PointerEvent) {
  if (wide.value || !comments.active) return
  const at = e.target as HTMLElement | null
  if (!at || root.value?.contains(at) || at.closest('[data-comment], [role="menu"]')) return
  if (props.editor.view.dom.contains(at)) comments.active = null
}

/**
 * The box to bring into sight once it is placed: a comment just started, or a thread opened in the
 * card under its passage. A passage near the foot of the window would put it below the edge, and
 * Comment would seem to do nothing.
 */
let reveal: string | null = null
watch(
  () => (drafting.value ? DRAFT_ANCHOR : comments.active),
  (id) => (reveal = id),
  { immediate: true },
)
function revealBox() {
  const id = reveal
  const at = root.value?.parentElement
  if (!id || !at) return
  const box = at.querySelector<HTMLElement>(
    wide.value ? `[data-note="${CSS.escape(id)}"]` : '[data-testid="comment-pop"]',
  )
  if (!box) return
  reveal = null
  // At once: a smooth scroll is cut short when the caret moves into the box.
  box.scrollIntoView({ block: 'nearest' })
}

let frame = 0
function relayout() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    measureRoom()
    place()
    if (reveal) void nextTick(revealBox)
  })
}
const resized = new ResizeObserver(relayout)
onMounted(() => {
  const host = root.value?.parentElement
  if (host) resized.observe(host)
  const col = host && scroller(host)
  if (col) resized.observe(col)
  document.addEventListener('pointerdown', onDown, true)
  void document.fonts?.ready.then(relayout)
  relayout()
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  resized.disconnect()
  sizes.disconnect()
  document.removeEventListener('pointerdown', onDown, true)
  hover(null)
})
watch(
  () => [props.tick, comments.list, comments.draft, comments.active, wide.value],
  async () => {
    await nextTick()
    relayout()
  },
)
</script>

<template>
  <div
    ref="root"
    class="comment-margin"
    :class="wide ? 'wide' : 'narrow'"
    :style="wide ? { width: `${width}px` } : undefined"
    data-testid="comment-margin"
    :aria-label="t('comments.margin.label')"
    role="complementary"
    @keydown="onKey"
  >
    <template v-if="wide">
      <template v-for="s in spots" :key="s.id">
        <div
          v-if="s.id === DRAFT_ANCHOR ? drafting : true"
          :ref="observe"
          class="note"
          :class="{ open: s.id === DRAFT_ANCHOR || comments.active === s.id }"
          :data-note="s.id"
          :style="{ top: `${tops.get(s.id) ?? s.top}px` }"
          @mouseenter="hover(s.id === DRAFT_ANCHOR ? null : s.id)"
          @mouseleave="hover(null)"
        >
          <CommentDraft v-if="s.id === DRAFT_ANCHOR" :quote="false" @done="written" />
          <CommentCard
            v-else-if="comments.active === s.id"
            :comment="byId.get(s.id)!"
            :quote="false"
            active
          />
          <button
            v-else
            type="button"
            class="peek"
            :class="{ shiro: byId.get(s.id)!.source === 'shiro' }"
            :aria-label="
              writers.hides(byId.get(s.id)!)
                ? t('blocking.comment')
                : t('comments.by', { name: byId.get(s.id)!.author })
            "
            data-testid="margin-note"
            @click="open(s.id)"
          >
            <span v-if="writers.hides(byId.get(s.id)!)" class="peek-text">{{
              t('blocking.comment')
            }}</span>
            <span v-else class="peek-text">
              <b>{{ byId.get(s.id)!.author }}</b>
              {{ plainMarkdown(byId.get(s.id)!.text) }}
            </span>
            <span v-if="byId.get(s.id)!.replies?.length" class="count">{{
              byId.get(s.id)!.replies!.length
            }}</span>
          </button>
        </div>
      </template>
    </template>
    <template v-else>
      <button
        v-for="g in pins"
        :key="g.ids[0]"
        type="button"
        class="pin"
        :class="{ on: openGroup === g }"
        :style="{ top: `${g.top}px` }"
        :aria-label="t('comments.margin.pin', { n: g.ids.length }, g.ids.length)"
        :aria-expanded="openGroup === g"
        data-testid="margin-pin"
        @click="open(g.ids[0]!)"
        @mouseenter="hover(g.ids[0]!)"
        @mouseleave="hover(null)"
      >
        <MessageSquare :size="13" :stroke-width="2" aria-hidden="true" />
        <span v-if="g.ids.length > 1">{{ g.ids.length }}</span>
      </button>
    </template>
  </div>
  <div
    v-if="!wide && cardSpot && (drafting || cardThreads.length)"
    class="comment-pop"
    data-testid="comment-pop"
    :style="{ top: `${cardSpot.bottom + 8}px` }"
    @keydown="onKey"
  >
    <IconButton
      v-if="!drafting"
      class="pop-close"
      :label="t('comments.margin.close')"
      :size="26"
      @click="close"
    >
      <X :size="15" :stroke-width="1.8" />
    </IconButton>
    <div class="pop-body">
      <CommentDraft v-if="drafting" :quote="false" @done="written" />
      <CommentCard v-for="c in cardThreads" :key="c.id" :comment="c" :quote="false" active />
    </div>
  </div>
</template>

<style scoped>
.comment-margin {
  position: absolute;
  top: 0;
  left: calc(100% + 24px);
  z-index: 2;
  height: 0;
}
.comment-margin.narrow {
  left: calc(100% + 6px);
}
.note {
  position: absolute;
  left: 0;
  right: 0;
  /* Brought into sight clear of Write's header and of the fade over its bottom bar. */
  scroll-margin-block: 56px 72px;
  transition: top var(--dur-fast, 0.15s) var(--ease, ease);
}
.note.open {
  z-index: 1;
}
.peek {
  display: flex;
  align-items: flex-start;
  gap: 4px;
  width: 100%;
  padding: 6px 10px;
  border: 0;
  border-left: 2px solid color-mix(in srgb, var(--label-ochre) 60%, transparent);
  border-radius: 0 var(--radius-md) var(--radius-md) 0;
  background: var(--sheet-sunken);
  text-align: left;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.peek-text {
  flex: 1;
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.peek.shiro {
  border-left-color: var(--ai);
}
.peek:hover {
  color: var(--ink);
  background: var(--hover);
}
.peek b {
  font-weight: 500;
  color: var(--ink);
}
.count {
  flex: none;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--sheet);
  color: var(--ink-muted);
}
.pin {
  position: absolute;
  left: 0;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 22px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--radius-md);
  background: none;
  font: var(--type-ui-meta);
  font-weight: 600;
  color: var(--label-ochre);
  cursor: pointer;
}
.pin:hover,
.pin.on {
  background: color-mix(in srgb, var(--label-ochre) 14%, transparent);
}
.comment-pop {
  position: absolute;
  left: 0;
  scroll-margin-block: 56px 72px;
  z-index: 3;
  width: min(380px, 100%);
  padding: 6px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
}
.pop-body {
  max-height: calc(60 * var(--vh));
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pop-close {
  position: absolute;
  top: -11px;
  right: -11px;
  z-index: 1;
  border: 1px solid var(--line-strong);
  border-radius: 50%;
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.comment-pop :deep(.comment-card.active),
.comment-pop :deep(.comment-draft) {
  border-color: transparent;
  box-shadow: none;
}
@media (prefers-reduced-motion: reduce) {
  .note {
    transition: none;
  }
}
</style>
