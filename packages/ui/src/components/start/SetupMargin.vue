<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useSettingUpStore } from '../../stores/settingUp'
import { useSetupCommentsStore, type SetupTarget } from '../../stores/setupComments'
import SetupComment from './SetupComment.vue'

/**
 * With AI's comments in a right margin, as in Write's editor (2026-12-04, picks 2A, 3A):
 * each card level with what it is on (`[data-comment-at]` on the sheet), pushed down when two
 * would meet, the one in front tied to its place by a short ochre line. What a comment is on keeps
 * an ochre edge (`data-commented`). Where the sheet is too narrow for a margin (a phone), the
 * comment being written or read rises from the bottom instead, saying what it is on.
 */
const props = defineProps<{
  /** The sheet the targets are on. */
  root: HTMLElement | null
  /** Names a target, for a card away from it. */
  about: (t: SetupTarget) => string
  /** Words to start the comment on a target with, as chips under it. */
  chips?: (t: SetupTarget) => string[]
}>()
const emit = defineEmits<{ used: [on: boolean] }>()
const comments = useSetupCommentsStore()
const settingUp = useSettingUpStore()
const box = ref<HTMLElement>()
const cards = new Map<string, HTMLElement>()
const GAP = 8
/** No tie longer than this: across the outline's columns it would strike through the others. */
const TIE = 240
/** Between what a comment is on and its card, when the card comes in beside it. */
const NEAR = 28
/** Kept clear at the margin's top and bottom: a card never runs out of the window. */
const EDGE = 16

interface Item {
  id: string
  key: string
  target: SetupTarget
}
const items = computed<Item[]>(() => [
  ...comments.threads.map((x) => ({ id: x.id, key: x.key, target: x.target })),
  ...(comments.draft && comments.draftKey
    ? [{ id: 'draft', key: comments.draftKey, target: comments.draft }]
    : []),
])
const threadOf = (id: string) => comments.threads.find((x) => x.id === id)

/** Where each card sits (its top in the margin), and the tie of the one in front. */
const tops = ref<Record<string, number>>({})
const here = ref<string[]>([])
const tie = ref<{ left: number; width: number; top: number } | null>(null)
/**
 * Where the cards stand, from the margin's left edge: in beside the question or the chapter they
 * are on, rather than at the window's edge with empty sheet between (2026-12-04); at the
 * edge (0) on the outline, whose columns run under the margin.
 */
const lane = ref(0)
/** The tallest a card may be: the margin less its edges; a longer thread scrolls inside it. */
const room = ref(0)
/** Too narrow for a margin: one card, from the bottom. */
const pop = ref(false)
const front = computed(() =>
  comments.draft ? 'draft' : (comments.active ?? comments.threads.at(-1)?.id ?? null),
)

/**
 * Where a passage's words are in the text of its scene (`[data-taste-scene]`), across the marks
 * the text is drawn with: a Range, or null when they are gone.
 */
function rangeOf(el: Element, quote: string): Range | null {
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  let all = ''
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    nodes.push(n as Text)
    all += (n as Text).data
  }
  const at = all.indexOf(quote)
  if (at < 0 || !quote) return null
  const range = document.createRange()
  let pos = 0
  let started = false
  for (const n of nodes) {
    const end = pos + n.data.length
    if (!started && at < end) {
      range.setStart(n, at - pos)
      started = true
    }
    if (started && at + quote.length <= end) {
      range.setEnd(n, at + quote.length - pos)
      return range
    }
    pos = end
  }
  return null
}
/** The passages with a comment, lit as Write lights a commented passage. */
const HL = 'setup-comments'
let lit = ''
function light(ranges: { key: string; range: Range }[]) {
  const keys = ranges.map((x) => x.key).join('\n')
  if (keys === lit) return
  lit = keys
  const reg = (globalThis.CSS as { highlights?: Map<string, unknown> } | undefined)?.highlights
  const H = (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight
  if (!reg || !H) return
  if (ranges.length) reg.set(HL, new H(...ranges.map((x) => x.range)))
  else reg.delete(HL)
}

let frame = 0
let marked: Element[] = []
/** One layout on the next frame, however many changes ask for it before then. */
function schedule() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0
      place()
    })
}
/**
 * What moves the cards, watched only while there are comments: the sheet and the margin resized,
 * a card or what one is on resized, a scroll anywhere on the sheet, and the sheet's content
 * changing (an answer typed, a draft streaming in above a place). Each asks for one layout.
 */
let ro: ResizeObserver | null = null
let mo: MutationObserver | null = null
let watching: HTMLElement | null = null
/** The places of the comments, and their columns, measured for their size. */
let sized: Element[] = []
function size(els: Element[]) {
  if (!ro) return
  for (const el of sized) if (!els.includes(el)) ro.unobserve(el)
  for (const el of els) if (!sized.includes(el)) ro.observe(el)
  sized = els
}
function unwatch() {
  const root = watching
  ro?.disconnect()
  mo?.disconnect()
  ro = mo = null
  sized = []
  watching = null
  if (!root) return
  root.removeEventListener('scroll', schedule, true)
  root.removeEventListener('input', schedule, true)
  root.removeEventListener('transitionend', schedule, true)
  window.removeEventListener('resize', schedule)
}
function watchFor(root: HTMLElement | null) {
  if (root === watching) return
  unwatch()
  if (!root) return
  watching = root
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(schedule)
    ro.observe(root)
    if (box.value) ro.observe(box.value)
    for (const el of cards.values()) ro.observe(el)
  }
  if (typeof MutationObserver !== 'undefined') {
    // The margin's own moves are not the sheet's changes.
    mo = new MutationObserver((rs) => {
      if (rs.some((r) => !box.value?.contains(r.target))) schedule()
    })
    mo.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'open'],
    })
  }
  root.addEventListener('scroll', schedule, { capture: true, passive: true })
  root.addEventListener('input', schedule, true)
  root.addEventListener('transitionend', schedule, true)
  window.addEventListener('resize', schedule)
}
function place() {
  const root = props.root
  const m = box.value
  if (!root || !m) return
  pop.value = root.clientWidth < 720
  const mr = m.getBoundingClientRect()
  const roomNow = Math.max(160, Math.floor(mr.height - 2 * EDGE))
  if (roomNow !== room.value) room.value = roomNow
  const found: { id: string; y: number; right: number; el: Element }[] = []
  /** The right edge of the column a near card must clear; null once an outline target is shown. */
  let clear: number | null = -Infinity
  const now: Element[] = []
  const passages: { key: string; range: Range }[] = []
  for (const it of items.value) {
    if (it.target.kind === 'passage') {
      const el = root.querySelector(`[data-taste-scene="${CSS.escape(it.target.scene)}"]`)
      const range = el && rangeOf(el, it.target.quote)
      if (!el || !range) continue
      const r = range.getBoundingClientRect()
      found.push({ id: it.id, y: r.top - mr.top, right: r.right - mr.left, el })
      passages.push({ key: it.key, range })
      if (clear !== null) clear = Math.max(clear, el.getBoundingClientRect().right - mr.left)
      continue
    }
    const el = root.querySelector(`[data-comment-at="${CSS.escape(it.key)}"]`)
    if (!el) continue
    const r = el.getBoundingClientRect()
    found.push({ id: it.id, y: r.top - mr.top, right: r.right - mr.left, el })
    now.push(el)
    if (it.target.kind === 'outline') clear = null
    else if (clear !== null) {
      // The whole question's column, so the card never sits over its title or its tip.
      const col = el.closest('[data-question]') ?? el
      clear = Math.max(clear, col.getBoundingClientRect().right - mr.left)
    }
  }
  const at = clear === null || clear === -Infinity ? 0 : Math.min(0, clear + NEAR)
  if (Math.abs(at - lane.value) > 0.5) lane.value = at
  light(passages)
  // The ochre edge on what has a comment.
  size([...new Set(now.flatMap((el) => [el, el.closest('[data-question]') ?? el]))])
  for (const el of marked) if (!now.includes(el)) el.removeAttribute('data-commented')
  for (const el of now)
    if (!el.hasAttribute('data-commented')) el.setAttribute('data-commented', '')
  marked = now
  // Cards in the order of their places; the one in front exactly level with its place, the ones
  // above it pushed up and the ones below pushed down where they would meet.
  found.sort((a, b) => a.y - b.y)
  const next: Record<string, number> = {}
  const f = found.findIndex((x) => x.id === front.value)
  const height = (id: string) => cards.get(id)?.offsetHeight ?? 80
  if (f >= 0) {
    // Level with its place, but whole in the window: pushed up from the bottom, never above the top.
    const fy = found[f]!.y
    next[found[f]!.id] = Math.max(EDGE, Math.min(fy, mr.height - EDGE - height(found[f]!.id)))
    for (let i = f + 1; i < found.length; i++) {
      const before = found[i - 1]!
      next[found[i]!.id] = Math.max(found[i]!.y, next[before.id]! + height(before.id) + GAP)
    }
    for (let i = f - 1; i >= 0; i--) {
      const after = found[i + 1]!
      next[found[i]!.id] = Math.min(found[i]!.y, next[after.id]! - height(found[i]!.id) - GAP)
    }
  } else {
    let bottom = -Infinity
    for (const x of found) {
      next[x.id] = Math.max(x.y, bottom + GAP)
      bottom = next[x.id]! + height(x.id)
    }
  }
  const ids = found.map((x) => x.id)
  if (ids.join() !== here.value.join()) here.value = ids
  if (Object.keys(next).some((k) => Math.abs((tops.value[k] ?? -1) - next[k]!) > 0.5))
    tops.value = next
  // The tie: from the place's right edge to the card in front, while the place is in view and near.
  const fr = found[f]
  const rr = root.getBoundingClientRect()
  const t =
    fr &&
    fr.y > rr.top - mr.top - 4 &&
    fr.y < rr.bottom - mr.top &&
    fr.right < at - 8 &&
    fr.right > at - TIE &&
    fr.y + 14 >= (next[fr.id] ?? 0) + 8 &&
    fr.y + 14 <= (next[fr.id] ?? 0) + height(fr.id) - 8
      ? { left: fr.right + 6, width: at - fr.right - 6, top: fr.y + 14 }
      : null
  if (JSON.stringify(t) !== JSON.stringify(tie.value)) tie.value = t
}
// Laid out while there are comments, and once more as the last goes, to clear its marks. Not on
// the first draft: the threads of Questions and the outline have nothing there, and the whole
// sheet was watched and laid out again at each word Shiro wrote.
function changed() {
  watchFor(items.value.length && !settingUp.drafting ? props.root : null)
  schedule()
}
watch(() => [items.value, front.value, props.root, settingUp.drafting] as const, changed, {
  flush: 'post',
})
onMounted(changed)
onBeforeUnmount(() => {
  unwatch()
  cancelAnimationFrame(frame)
  for (const el of marked) el.removeAttribute('data-commented')
  light([])
})
// A comment opened on a place: its card comes in front.
watch(
  () => comments.draftKey,
  (k) => k && (comments.active = null),
)

// The stage keeps clear of the margin while a card is in it.
watch(
  () => !pop.value && here.value.length > 0,
  (on) => emit('used', on),
  { immediate: true },
)

function keep(id: string, el: unknown) {
  const was = cards.get(id)
  if (was === el) return
  if (was) ro?.unobserve(was)
  if (el instanceof HTMLElement) {
    cards.set(id, el)
    ro?.observe(el)
  } else cards.delete(id)
}
const popItem = computed(() => items.value.find((x) => x.id === front.value) ?? null)
</script>

<template>
  <aside
    ref="box"
    class="setup-margin"
    :class="{ pop }"
    :aria-label="$t('comments.title')"
    data-testid="setup-margin"
  >
    <template v-if="!pop">
      <div
        v-if="tie && here.includes(front ?? '')"
        class="tie"
        aria-hidden="true"
        :style="{ left: `${tie.left}px`, width: `${tie.width}px`, top: `${tie.top}px` }"
      />
      <div
        v-for="it in items"
        v-show="here.includes(it.id)"
        :key="it.id"
        :ref="(el) => keep(it.id, el)"
        class="slot"
        :class="{ front: it.id === front }"
        :style="{
          top: `${tops[it.id] ?? 0}px`,
          left: `${lane}px`,
          '--setup-room': room ? `${room}px` : undefined,
        }"
      >
        <SetupComment
          :thread="threadOf(it.id)"
          :chips="it.id === 'draft' ? props.chips?.(it.target) : undefined"
        />
      </div>
    </template>
    <div v-else-if="popItem" class="slot popped">
      <SetupComment
        :key="popItem.id"
        :thread="threadOf(popItem.id)"
        :about="about(popItem.target)"
        :chips="popItem.id === 'draft' ? props.chips?.(popItem.target) : undefined"
      />
    </div>
  </aside>
</template>

<style scoped>
.setup-margin {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  width: var(--setup-margin, 296px);
  pointer-events: none;
}
.slot {
  position: absolute;
  left: 0;
  width: calc(var(--setup-margin, 296px) - var(--space-4));
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  transition:
    top var(--dur-base, 0.22s) var(--ease, ease),
    left var(--dur-base, 0.22s) var(--ease, ease);
}
.slot.front {
  z-index: 1;
}
.tie {
  position: absolute;
  height: 0;
  border-top: 1.5px solid var(--label-ochre);
  opacity: 0.8;
}
.setup-margin.pop {
  top: auto;
  left: 0;
  width: auto;
  bottom: 72px;
}
.slot.popped {
  position: relative;
  width: auto;
  margin: 0 var(--space-3);
  --setup-room: calc(60 * var(--vh));
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-pop, var(--shadow-card));
}
@media (prefers-reduced-motion: reduce) {
  .slot {
    transition: none;
  }
}
</style>

<style>
/* What a With AI comment is on is ringed in ochre, the colour of its card's tie, as a commented
   passage is lit in Write: the answer or the row itself, never a bar down the question's side
   (2026-12-04). The outline's cards ring themselves; the whole outline and the taste
   check are marked by their card alone. */
[data-comment-at^='q:'][data-commented] {
  border-radius: var(--radius-md);
  box-shadow:
    0 0 0 1.5px var(--label-ochre),
    0 0 0 5px color-mix(in srgb, var(--label-ochre) 16%, transparent);
  transition: box-shadow var(--dur-fast, 0.15s) var(--ease, ease);
}
/* A chapter's head, at the top of its column: its rule under the name turns ochre. */
[data-comment-at^='o:c:'][data-commented] {
  box-shadow: inset 0 -2px 0 var(--label-ochre);
}
::highlight(setup-comments) {
  background-color: color-mix(in srgb, var(--label-ochre) 22%, transparent);
}
</style>
