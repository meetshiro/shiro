<script setup lang="ts">
import { haptic } from '../../native/haptics'
import {
  chapterStartAt,
  type AvailableTemplate,
  type BinderNode,
  type TemplateGroups,
  type TextTemplate,
} from '@shiro/core'
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  FilePlus,
  FolderInput,
  FolderPlus,
  Library,
  Plus,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { useBoardRights } from '../../composables/useBoardRights'
import { useBookPages } from '../../composables/useBookPages'
import MenuRow from '../menu/MenuRow.vue'
import MenuSubRow from '../menu/MenuSubRow.vue'
import TemplateMenuItems from '../templates/TemplateMenuItems.vue'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlatform } from '../../platform'
import { useShortcutsStore } from '../../stores/shortcuts'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageRect } from '../../uiZoom'
import { stepOrder } from './stepOrder'

// Under one scene alone, always in sight just above the bottom bar, one quiet line lined up with the
// text: the scene before on the left, the scene after on the right, their titles in the book's
// italic like running heads, and between them a dot per scene, grouped by chapter, with this one
// lit. The steps run on
// across chapters, and then name the chapter they lead into. The keys are Write's next/previous
// scene shortcuts.
//
// The steps go on past the story's first scene, as the whole book reads: back through the pages
// before the story the writer writes (a dedication, a foreword), and then to the title page, which
// opens the whole book at its very top, on the cover when there is one (2026-12-05).
//
// On the book's last scene, where the next one would be, a + after the dots: New scene, New chapter
// (after this one), Start a chapter here, New part and a scene from a template.
const props = defineProps<{
  scene: string
  /** The scene templates for the scene's chapter, as every template menu shows them. */
  templates?: TemplateGroups<TextTemplate> | null
}>()
const emit = defineEmits<{
  /** `forward`: the scene comes after this one as the book reads. */
  open: [id: string, forward: boolean]
  /** The title page, from the first page of the book: the whole book opens at its top. */
  title: []
  new: [what: 'scene' | 'chapter' | 'start-chapter' | 'part']
  template: [t: AvailableTemplate<TextTemplate>]
}>()
const rights = useBoardRights()
const newOpen = ref(false)
/** What the + offers: a scene where the writer may write in the chapter, the rest with the book's. */
const offers = computed(() => {
  void workspace.version
  const v = workspace.vault
  const book = rights.value.book
  const folder = v?.parentOf(props.scene)?.path ?? ''
  return {
    scene: rights.value.folder(folder),
    book,
    start: book && !!v && !!chapterStartAt(v, props.scene),
    templates: !!props.templates && props.templates.book.length + props.templates.more.length > 0,
  }
})

const { t } = useI18n()
const workspace = useWorkspaceStore()
const shortcuts = useShortcutsStore()
const platform = usePlatform()
const { cover } = useBookPages()

/** Past this many scenes the dots show the open scene's chapter only. */
const MANY = 40

interface Step {
  /** The scene's id, or 'title' for the book's title page (and its cover). */
  id: string
  title: string
  /** The chapter it leads into, when it is not the open scene's. */
  chapter: string | null
}

const model = computed(() => {
  void workspace.version
  const v = workspace.vault
  const none = { prev: null, next: null, groups: [] as boolean[][], at: 0, of: 0 }
  if (!v) return none
  const all = v.scenes()
  const order = stepOrder(v)
  const k = order.findIndex((s) => s.id === props.scene)
  if (k < 0) return none
  const i = all.findIndex((s) => s.id === props.scene)
  const chapterOf = (s: BinderNode) => v.parentOf(s.id)?.id ?? v.manuscript.id
  const here = chapterOf(order[k]!)
  const step = (s: BinderNode | undefined): Step | null => {
    if (!s) return null
    const there = v.parentOf(s.id)
    const crosses = chapterOf(s) !== here
    return {
      id: s.id,
      title: s.title || t('write.untitled'),
      // Scenes loose in the manuscript, and the pages before the story, have no chapter to name.
      chapter:
        crosses && there && there.id !== v.manuscript.id && !v.isMatter(s.id)
          ? there.title || t('write.untitledChapter')
          : null,
    }
  }
  // Before the book's first page: its title page, under the cover when there is one.
  const opening: Step = {
    id: 'title',
    title: cover.value ? t('pages.cover') : t('continuous.titlePage'),
    chapter: null,
  }
  // One group of dots per chapter, in book order; true marks the open scene.
  const shown = all.length > MANY ? all.filter((s) => chapterOf(s) === here) : all
  const groups: boolean[][] = []
  let last: string | null = null
  for (const s of shown) {
    const c = chapterOf(s)
    if (c !== last) groups.push([])
    groups[groups.length - 1]!.push(s.id === props.scene)
    last = c
  }
  return {
    prev: k === 0 ? opening : step(order[k - 1]),
    next: step(order[k + 1]),
    groups,
    // A page before the story is not one of its scenes: no dot lit, no position.
    at: i + 1,
    of: all.length,
  }
})

// The row lines up with the text, but the dots sit right above the word count, which is centered
// on the whole sheet (the outline beside the text pushes the text off center). The step before the
// dots is given just the room that puts them there, and the step after takes the rest: the two
// share all the row has. (The middle once grew by twice the distance instead, on both sides, and
// with the outline as a tree a chapter and its scene were cut to "C… R…".)
const nav = ref<HTMLElement>()
const where = ref<HTMLElement>()
/** The width of the first column in pixels, or null for two equal columns with the dots between. */
const before = ref<number | null>(null)
/** The least a step keeps: its arrow. */
const STEP_MIN = 32
/** The dots are more than the row holds (a long chapter on a phone): they scroll in their own
 *  window, the lit one kept in the middle, and fade out at the cut edges. */
const crowded = ref(false)
function measure() {
  const count = document.querySelector<HTMLElement>('[data-testid="word-count"]')
  const row = nav.value
  const dots = where.value?.querySelector<HTMLElement>('.dots')
  // No count on the line (a phone keeps it in the header's Tools): nothing to line up with.
  if (!count || !row || !dots || !count.offsetWidth) before.value = null
  else {
    const a = pageRect(count)
    const b = pageRect(row)
    const shift = a.left + a.width / 2 - (b.left + b.width / 2)
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0
    // What the two steps share, and where the first one ends for the dots to sit `shift` off the
    // row's middle. Neither step gives up its arrow; dots too many for the row keep to the middle.
    const room = b.width - dots.offsetWidth - 2 * gap
    before.value =
      room < 2 * STEP_MIN
        ? null
        : Math.round(Math.min(Math.max(room / 2 + shift, STEP_MIN), room - STEP_MIN))
  }
  void settle()
}
async function settle() {
  await nextTick()
  centerLit()
  await fit()
}
/** A step still too short for a chapter's name and its scene's: its chapter gives way, and the
 *  scene's name stays whole as long as it can. */
const tight = ref({ prev: false, next: false })
async function fit() {
  // Read with the chapters back in place, once the row is drawn with the dots where they now are.
  tight.value = { prev: false, next: false }
  await nextTick()
  const row = nav.value
  if (!row) return
  const cut = (side: 'prev' | 'next') =>
    [...row.querySelectorAll<HTMLElement>(`.step.${side} .title, .step.${side} .chapter`)].some(
      (el) => el.scrollWidth > el.clientWidth + 1,
    )
  tight.value = { prev: cut('prev'), next: cut('next') }
}
function centerLit() {
  const box = where.value
  if (!box) return
  crowded.value = box.scrollWidth > box.clientWidth + 1
  const lit = box.querySelector<HTMLElement>('i.on')
  if (!crowded.value || !lit) return void (box.scrollLeft = 0)
  const a = pageRect(box)
  const b = pageRect(lit)
  box.scrollLeft += b.left + b.width / 2 - (a.left + a.width / 2)
}
onMounted(measure)
watch(
  () => [props.scene, model.value.groups.length, model.value.of],
  () =>
    void nextTick(() => {
      centerLit()
      void fit()
    }),
)
// The row moves without changing size when the outline beside the text comes or goes: everything
// between it and the sheet is watched, since one of them is what changed size.
const watched = computed(() => {
  const all: HTMLElement[] = []
  for (let el = nav.value ?? null; el; el = el.parentElement) {
    all.push(el)
    if (el.classList.contains('sheet')) break
  }
  return all
})
useResizeObserver(watched, measure)
useEventListener(window, 'resize', measure)

function go(s: Step, forward: boolean) {
  haptic('tick')
  if (s.id === 'title') emit('title')
  else emit('open', s.id, forward)
}
function keys(id: string) {
  return shortcuts.keys(id) ? shortcuts.show(id, platform.mac) : ''
}
function label(dir: 'prev' | 'next', s: Step) {
  if (s.id === 'title') return t('write.step.prevOpening', { title: s.title })
  const where = s.chapter ? t('write.step.inChapter', { chapter: s.chapter }) : ''
  return t(`write.step.${dir}Label`, { title: s.title }) + where
}
</script>

<template>
  <nav
    v-if="model.prev || model.next || offers.scene || offers.book"
    ref="nav"
    class="scene-stepper"
    :aria-label="t('write.step.nav')"
    :style="before === null ? undefined : { '--before': `${before}px` }"
    data-testid="scene-stepper"
  >
    <button
      v-if="model.prev"
      type="button"
      class="step prev tap-tall"
      :class="{ tight: tight.prev }"
      :aria-label="label('prev', model.prev)"
      :title="keys('previous-scene') || undefined"
      data-testid="step-prev"
      @click="go(model.prev, false)"
    >
      <ArrowLeft :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span class="title">{{ model.prev.title }}</span>
      <span v-if="model.prev.chapter" class="chapter">· {{ model.prev.chapter }}</span>
    </button>
    <span v-else aria-hidden="true" />
    <span ref="where" class="where" :class="{ crowded }" data-testid="step-where">
      <span class="dots" aria-hidden="true">
        <span v-for="(group, g) in model.groups" :key="g" class="group">
          <i v-for="(on, d) in group" :key="d" :class="{ on }" />
        </span>
      </span>
      <span v-if="model.at" class="sr-only">{{
        t('write.step.position', { at: model.at, of: model.of })
      }}</span>
      <DropdownMenuRoot v-if="!model.next && (offers.scene || offers.book)" v-model:open="newOpen">
        <DropdownMenuTrigger
          class="add"
          :class="{ open: newOpen }"
          :aria-label="t('write.step.new')"
          :title="t('write.step.new')"
          data-testid="step-new"
        >
          <Plus :size="12" :stroke-width="2" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent
            class="shiro-menu"
            side="top"
            align="center"
            :side-offset="6"
            data-testid="step-new-menu"
          >
            <MenuRow
              v-if="offers.scene"
              :icon="FilePlus"
              :label="t('write.step.newScene')"
              :hint="keys('new-scene') || null"
              data-testid="step-new-scene"
              @select="emit('new', 'scene')"
            />
            <MenuRow
              v-if="offers.book"
              :icon="FolderPlus"
              :label="t('itemMenu.newChapterAfter')"
              :hint="keys('new-chapter') || null"
              data-testid="step-new-chapter"
              @select="emit('new', 'chapter')"
            />
            <MenuRow
              v-if="offers.start"
              :icon="FolderInput"
              :label="t('itemMenu.startChapter')"
              data-testid="step-start-chapter"
              @select="emit('new', 'start-chapter')"
            />
            <MenuRow
              v-if="offers.book"
              :icon="Library"
              :label="t('write.step.newPart')"
              data-testid="step-new-part"
              @select="emit('new', 'part')"
            />
            <template v-if="offers.scene && offers.templates && templates">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <MenuSubRow :icon="FileText" :label="t('write.step.fromTemplate')">
                <TemplateMenuItems :groups="templates" @pick="(x) => emit('template', x)" />
              </MenuSubRow>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </span>
    <button
      v-if="model.next"
      type="button"
      class="step next tap-tall"
      :class="{ tight: tight.next }"
      :aria-label="label('next', model.next)"
      :title="keys('next-scene') || undefined"
      data-testid="step-next"
      @click="go(model.next, true)"
    >
      <span v-if="model.next.chapter" class="chapter">{{ model.next.chapter }} ·</span>
      <span class="title">{{ model.next.title }}</span>
      <ArrowRight :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <span v-else aria-hidden="true" />
  </nav>
</template>

<style scoped>
/* On a phone, while the keyboard is up, the line goes: the room is the text's. */
.keyboard-open .scene-stepper {
  display: none;
}
.scene-stepper {
  display: grid;
  /* The dots take what they need, but never push the steps (or the page) past the row: past that,
     they scroll in their own window. The steps keep room for their arrow at least. */
  grid-template-columns: minmax(32px, var(--before, 1fr)) minmax(0, max-content) minmax(32px, 1fr);
  align-items: center;
  gap: var(--space-4);
  min-height: 36px;
  /* The names line up with the text above; the hover fill reaches past it. */
  margin: 0 -8px;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: inherit;
  /* Running heads: the book's own face, in italic. */
  font-family: var(--manuscript-font, var(--font-serif));
  font-size-adjust: var(--manuscript-adjust, none);
  font-size: 15px;
  font-style: italic;
  line-height: 20px;
  cursor: pointer;
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease);
}
.step.prev {
  justify-self: start;
}
.step.next {
  justify-self: end;
}
.step svg {
  flex: none;
}
.step:hover {
  background: var(--nav-hover);
  color: var(--ink);
}
.step:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.title,
.chapter {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.title {
  flex: 0 1 auto;
}
.chapter {
  flex: 0 2 auto;
  color: var(--ink-faint);
}
.step.tight .chapter {
  display: none;
}
.where {
  display: flex;
  justify-content: center;
  min-width: 0;
  overflow: hidden;
}
.where.crowded {
  justify-content: flex-start;
  padding-inline: 12px;
  mask-image: linear-gradient(
    to right,
    transparent,
    black 24px,
    black calc(100% - 24px),
    transparent
  );
}
.dots {
  flex: none;
}
/* The + where the next scene's dot would be: a dot's quiet ring, filled under the pointer. */
.add {
  flex: none;
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  margin-left: 6px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--ink-faint) 55%, transparent);
  border-radius: 50%;
  background: transparent;
  color: var(--ink-muted);
  cursor: pointer;
  transition:
    background var(--dur-press) var(--ease),
    color var(--dur-press) var(--ease),
    border-color var(--dur-press) var(--ease);
}
.add:hover,
.add.open {
  border-color: var(--ink);
  background: var(--nav-hover);
  color: var(--ink);
}
.add:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
/* A touch target a finger can find, around the small ring. */
@media (pointer: coarse) {
  .add {
    position: relative;
  }
  .add::after {
    content: '';
    position: absolute;
    inset: -12px;
  }
}
.dots {
  display: flex;
  align-items: center;
  gap: 8px;
}
.group {
  display: flex;
  align-items: center;
  gap: 4px;
}
.group i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--ink-faint);
  opacity: 0.4;
}
.group i.on {
  width: 14px;
  border-radius: 3px;
  background: var(--ink);
  opacity: 1;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
@media (prefers-reduced-motion: reduce) {
  .step {
    transition: none;
  }
}
</style>
