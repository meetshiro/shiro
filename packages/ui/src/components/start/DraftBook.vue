<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNextScenesStore } from '../../stores/nextScenes'
import { usePassesStore } from '../../stores/passes'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import ContinuousView from '../write/ContinuousView.vue'
import DraftStop from './DraftStop.vue'
import { useDraftStop } from './draftStop'

// With AI's first draft as it is written into the book (docs/start-with-ai, "The first draft"),
// on the wizard's own sheet (2026-12-04: Write's whole view is too busy, the writer stays
// in With AI). The whole book, in Write's own editor without its chrome: Read while Shiro writes
// (7A), so the writer reads and comments anywhere; paused, it takes typing. The sheet's foot has
// Pause and how far the draft is. The taste check after the first chapter is this same book, not
// a page of its own (2026-12-04: the design changed once the chapter was written): it goes
// to the chapter's start, the writer reads, comments on words as anywhere in the book, or says what
// should change in the whole chapter from the stop's own card (DraftStop).
const props = defineProps<{
  /** The first chapter drafted, the rest waiting for how it reads. */
  tasting?: boolean
}>()
const { t } = useI18n()
const next = useNextScenesStore()
const passes = usePassesStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()

const lang = computed(() => workspace.vault?.project.language ?? 'en')
const job = computed(() => next.book.job)
const running = computed(() => job.value?.state === 'running')
/** Where the book opens: the scene Shiro is on, else the first it drafts. */
const anchor = ref(
  (props.tasting ? chapterStart() : null) ?? job.value?.current ?? job.value?.scenes[0] ?? null,
)

const view = ref<InstanceType<typeof ContinuousView>>()
const page = ref<HTMLElement>()

// Stopped, for any reason (pick 5D): the scenes still to write leave the page, and the stop's card
// stands under the last words, over faint lines for them. A style of the scenes' own ids, as the
// editor draws its sections itself.
const stop = useDraftStop()
const hide = document.createElement('style')
hide.dataset.draftStop = ''
document.head.append(hide)
watchEffect(() => {
  // Never the scene Shiro stopped in: its words stay on the page.
  const ids = stop.kind.value ? stop.unstarted.value : []
  const at = stop.kind.value ? stop.stopAt.value : null
  // Where it stopped and everything after it (back matter pages too), and any other scene not
  // started, one by one (one that failed before scenes written after it); the editor's room for
  // typing past the end, and the last scene's page height, go too, so the card sits right under
  // the last words.
  const sel = (id: string) => `.draft-book section.scene-section[data-scene="${CSS.escape(id)}"]`
  hide.textContent =
    ids.length && at
      ? `${[sel(at), `${sel(at)} ~ section.scene-section`, ...ids.filter((id) => id !== at).map(sel), '.draft-book .book-leaf.back'].join(',\n')} { display: none !important; }\n.draft-book .manuscript { padding-bottom: 0 !important; min-height: 0 !important; }\n.draft-book section.scene-section:has(+ section[data-scene="${CSS.escape(at)}"]) { min-height: 0 !important; }`
      : ''
})
// Shiro's changes reload the scene here, as Write's whole book does.
const release = shiro.lend({
  scene: () => view.value?.current ?? null,
  holds: (id) => !!view.value?.ids.includes(id),
  flush: async () => {
    await view.value?.flush()
  },
  async reload(_added, scene) {
    if (!(scene && (await view.value?.reloadScene(scene)))) await view.value?.reload()
  },
})

// Read while Shiro writes, Write's way back once it stops; the writer's own posture after.
const before = passes.mode
watch(
  running,
  (on) => {
    const m = on ? 'read' : before === 'read' ? 'draft' : before
    if (passes.mode !== m) passes.setMode(m)
  },
  { immediate: true },
)

/** The first scene of the chapter the draft stopped after: the one of the scene drafted last. */
function chapterStart(): string | null {
  const v = workspace.vault
  const last = Object.values(next.drafts)
    .sort((a, b) => a.at.localeCompare(b.at))
    .pop()
  if (!v || !last) return null
  const ch = v.chapterOf(last.scene)?.id ?? null
  return v.scenes().find((s) => (v.chapterOf(s.id)?.id ?? null) === ch)?.id ?? null
}
watch(
  () => props.tasting,
  async (on) => {
    if (!on) return
    // Once the chapter's last words have landed in the view.
    await view.value?.flush()
    const id = chapterStart()
    if (id && view.value?.ids.includes(id)) toChapterHead(id)
  },
  { immediate: true },
)
/**
 * The page goes back to the chapter's head for the taste check: eased, the way a reader turns
 * back, where it went there in one frame from two thousand pixels down; at once when the writer
 * asked for less motion.
 */
let easing = 0
function toChapterHead(id: string) {
  const sc = page.value
  if (!sc || !view.value) return
  const from = sc.scrollTop
  // Where the view puts the chapter's head, the caret there; then the page travels to it.
  view.value.goToScene(id)
  const head = () =>
    sc.querySelector<HTMLElement>(`section.scene-section[data-scene="${CSS.escape(id)}"]`)
  const h = head()
  const to = sc.scrollTop
  const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!h || still || Math.abs(to - from) < 2) return
  const at = h.getBoundingClientRect().top - sc.getBoundingClientRect().top
  sc.scrollTop = from
  const ms = Math.min(1100, 450 + Math.abs(to - from) * 0.2)
  const start = performance.now()
  cancelAnimationFrame(easing)
  const step = (now: number) => {
    const el = head()
    if (!el) return
    const k = Math.min(1, (now - start) / ms)
    const e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2
    // Measured again each frame: the scenes passed on the way are laid out as they come.
    const target =
      sc.scrollTop + el.getBoundingClientRect().top - sc.getBoundingClientRect().top - at
    sc.scrollTop = from + (target - from) * e
    if (k < 1) easing = requestAnimationFrame(step)
  }
  easing = requestAnimationFrame(step)
}

/** A key typed in the book while Shiro writes: how to type, for a moment. */
const hint = ref(false)
let hintTimer: ReturnType<typeof setTimeout> | undefined
function onKey(e: KeyboardEvent) {
  if (!running.value || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key.length !== 1 && e.key !== 'Backspace' && e.key !== 'Enter') return
  // Space pages down, as in any page being read.
  if (e.key === ' ') return
  const el = e.target as HTMLElement | null
  if (!el?.closest?.('.draft-book')) return
  if (el.closest('input, textarea, [contenteditable="true"]')) return
  // Enter on a button or a link (a comment's Reply or Send) does what it says.
  if (e.key === 'Enter' && el.closest('button, a[href], [role="button"]')) return
  // The key goes nowhere else (no find-as-you-type): the book is Shiro's for now.
  e.preventDefault()
  e.stopPropagation()
  hint.value = true
  clearTimeout(hintTimer)
  hintTimer = setTimeout(() => (hint.value = false), 3000)
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(async () => {
  window.removeEventListener('keydown', onKey, true)
  cancelAnimationFrame(easing)
  hide.remove()
  clearTimeout(hintTimer)
  await view.value?.flush()
  release()
  if (passes.mode === 'read' && before !== 'read') passes.setMode(before)
})
</script>

<template>
  <div class="draft-book" data-testid="draft-book" :data-tasting="tasting || undefined">
    <!-- The page takes focus by keyboard: Space and Page Down scroll it from the first key. -->
    <div
      ref="page"
      class="ms page"
      tabindex="0"
      role="region"
      :aria-label="t('start.flow.stage.draft')"
    >
      <div class="column">
        <ContinuousView
          ref="view"
          scope="book"
          :anchor="anchor"
          start="text"
          :lang="lang"
          :spell="null"
          :research="false"
          :shared="false"
        />
        <DraftStop />
      </div>
    </div>
    <p
      v-if="hint || (job?.state === 'paused' && !tasting)"
      class="hint"
      role="status"
      data-testid="draft-bar-hint"
    >
      {{ t(running ? 'start.draftPage.pauseToType' : 'start.draftPage.pausedHint') }}
    </p>
  </div>
</template>

<style scoped>
.draft-book {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  outline: none;
  padding: 8px var(--gutter) 0;
  border-radius: var(--radius-md);
  /* The lines run to the foot's rule, fading only in its last few pixels (no blank band). */
  mask-image: linear-gradient(
    to bottom,
    transparent,
    black 24px,
    black calc(100% - 12px),
    transparent
  );
}
.page:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
.column {
  max-width: var(--manuscript-measure, 640px);
  margin: 0 auto;
  padding-bottom: calc(30 * var(--vh));
}
.hint {
  position: absolute;
  left: 50%;
  bottom: 12px;
  transform: translateX(-50%);
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  background: var(--paper-sunken);
  padding: 3px 10px;
  border-radius: 8px;
  white-space: nowrap;
}
</style>
