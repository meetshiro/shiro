<script setup lang="ts">
import {
  bookOf,
  countChars,
  countWords,
  eighthsLabel,
  estimatePages,
  GENKO,
  gridPages,
  manuscriptText,
  textLines,
  isScriptFormat,
  plainProse,
  printSettings,
  sceneFormat,
  sceneInfo,
  scriptMinutes,
  scriptPages,
  scriptPage,
  scriptStyle,
  type CompileSettings,
} from '@shiro/core'
import { editorMarkdown, sectionMarkdown, selectedText } from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { computed, onBeforeUnmount, ref, shallowRef, watch, watchEffect } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import GoalPopover from '../shell/GoalPopover.vue'
import { useTemplateEditStore } from '../../stores/templateEdit'
import ModeMenu from '../revise/ModeMenu.vue'
import SprintControl from '../shell/SprintControl.vue'
import SaveStatus from '../shell/SaveStatus.vue'
import { phoneCount } from '../../composables/phoneCount'
import { useSaveView } from '../../composables/useSaveStatus'
import { useSprintStore } from '../../stores/sprint'
import ReadingSign from './ReadingSign.vue'
import FirstWords from './FirstWords.vue'
import { useAiStore } from '../../stores/ai'
import { useFirstWordsPill } from '../../onboarding/checklist'
import { useWorkspaceStore } from '../../stores/workspace'
import { JAPANESE_UNITS, WESTERN_UNITS, useUiStore, type CountUnit } from '../../stores/ui'

// The one line at the foot of the sheet in Write. In its middle, the scene's count as it is typed:
// words, characters, characters without spaces, reading time, printed pages, or nothing; a click on
// it steps to the next, remembered with the editor settings. "38 of 1,204 words" while selecting, and
// a small ring that fills toward the scene's target, vermilion once reached, only when the scene has
// one. At the right end, the goal ring once a goal is set (goals are set in Publish), and how the
// writer is working (Write, Suggest, Revise, Read). The sprint timer (which sets one up, or shows the
// one running; Cmd+K's "Writing sprint" opens it too) is owned here but shows in the sheet's header,
// left of Focus, beside the save state (SaveStatus) and the scene's menu: starting a sprint and
// entering focus are both ways to start writing, and the other lenses show a running sprint there
// too. On a phone, where that corner is not there, it stays at the right end of this line.
const props = defineProps<{
  editor: Editor | null
  /**
   * The scene in view. In the continuous view, the one the caret is in while it shows, else the
   * one on screen as the writer scrolls (what the drawer follows).
   */
  scene: string | null
  /**
   * The continuous view: the editor holds several scenes, the scene's words are its section's:
   * the scene in view's, else the caret's.
   */
  many?: boolean
  /** Settings: count words as they are typed. Off, the line keeps the details. */
  live?: boolean
  /**
   * A chapter's page (ChapterPage.vue): no text is open, so the line shows only the chapter's
   * words, without the sprint, the goal or the mode, which are for writing.
   */
  chapterWords?: number | null
}>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const { shown: saveShown } = useSaveView()
const templateEdit = useTemplateEditStore()
const ai = useAiStore()

/**
 * The getting started checklist's first words, while that line is still to do: a small ring and
 * "84 / 250 first words" beside the count (FirstWords.vue), so the line is counted where the words
 * are written. Reached, it says so for a moment, then hands over to the next line.
 */
const firstWords = useFirstWordsPill()

const sprintOpen = ref(false)
const sprintStore = useSprintStore()
/**
 * The sprint lives in Focus's menu (pick 3B): in the header only while one runs, or while its setup
 * is open (it anchors the setup's popover).
 */
const sprintShown = computed(
  () => sprintOpen.value || !!(sprintStore.here && sprintStore.run),
)
const phone = useMediaQuery('(max-width: 699px)')
/**
 * On a phone the count is not under the text but in the header's ⋯ menu (phoneCount), with the
 * sprint and the way of working: the screen is the text's. The scene's target ring and the
 * first words stay on the line, which goes when nothing is left on it. In focus, where the
 * header's menu is not, the count stays.
 */
const countAway = computed(() => phone.value && !ui.focus)
const goalSet = computed(() => !!(workspace.goals.daily || workspace.goals.target))
// Cmd+K's "Writing sprint" opens the setup here. Taken when Write mounts too, since the palette may
// have just opened Write from another lens: then the setup waits for the editor to take the caret
// (it does so a frame after it opens a scene), or it would close again at once.
const setupAsked = ref(false)
watch(
  () => ui.command,
  (c) => {
    if (c?.name !== 'sprint-setup') return
    ui.command = null
    setupAsked.value = true
  },
  { immediate: true },
)
watch(
  [setupAsked, () => props.editor],
  ([asked, ed]) => {
    if (!asked || !ed) return
    setupAsked.value = false
    const open = () => {
      ed.off('focus', open)
      clearTimeout(late)
      requestAnimationFrame(() => (sprintOpen.value = true))
    }
    const late = setTimeout(open, 400)
    if (ed.isFocused) open()
    else ed.on('focus', open)
  },
  { immediate: true },
)

// Made before `count`, which the immediate watch on the editor runs at once.
const node = computed(() => {
  void workspace.version
  return props.scene ? (workspace.vault?.node(props.scene) ?? null) : null
})
/** The scene's format when it is a script: it counts in pages, as productions do. */
const scriptFormat = computed(() => {
  const v = workspace.vault
  if (!v || !node.value) return null
  const f = sceneFormat(node.value.meta, bookOf(v.project, v.series))
  return isScriptFormat(f) ? f : null
})
const sceneWords = ref(0)
/** A script scene's length in eighths of a page (industry pages); null for prose. */
const scriptEighths = ref<number | null>(null)
const selection = ref(0)
/** The scene's and the selection's characters, with and without spaces (line breaks never count). */
const chars = ref({ all: 0, solid: 0 })
const selChars = ref({ all: 0, solid: 0 })
const charsOf = countChars
/**
 * The scene's characters as the book total counts them, from its Markdown read as prose (no
 * private notes, comments or markup), so the scene being typed and the saved ones count alike.
 * Counted only while the line shows the book's characters.
 */
const proseChars = ref(0)
/** Lines the scene takes on manuscript paper of 20 characters by 20 lines (Japanese). */
const sheetLines = ref(0)
const japanese = computed(() => workspace.vault?.project.language === 'ja')
const linesOf = (md: string) => textLines(manuscriptText(md), GENKO.chars)
const onSheets = () =>
  japanese.value && ['genko', 'bookGenko', 'pages'].includes(ui.editor.countShows)
const proseOf = (md: string) => charsOf(plainProse(md)).all
/** Read from the store, not `unit`: the first count runs before `unit` is made. */
const bookChars = () =>
  ui.editor.countShows === 'bookCharacters' ||
  (japanese.value && ui.editor.countShows === 'bookWords')
let timer: ReturnType<typeof setTimeout> | undefined

function count() {
  const ed = props.editor
  if (!ed || ed.isDestroyed) return
  const { state } = ed
  let sel = selectedText(state)
  if (props.many) {
    // The scene in view's section, else the one the caret is in.
    const $h = state.selection.$head
    const caret = $h.depth >= 1 ? $h.node(1) : null
    let section = caret
    if (props.scene && caret?.attrs.id !== props.scene)
      state.doc.forEach((node) => {
        if (node.type.name === 'sceneSection' && node.attrs.id === props.scene) section = node
      })
    // A selection counts against its own scene only, not one scrolled to away from it.
    if (section !== caret) sel = ''
    const text = section ? section.textBetween(0, section.content.size, '\n\n', ' ') : ''
    sceneWords.value = text ? countWords(text) : 0
    chars.value = charsOf(text)
    scriptEighths.value =
      scriptFormat.value && section ? pagesOfScript(sectionMarkdown(section)) : null
    proseChars.value = bookChars() && section ? proseOf(sectionMarkdown(section)) : 0
    sheetLines.value = onSheets() && section ? linesOf(sectionMarkdown(section)) : 0
  } else {
    const body = editorMarkdown(ed)
    sceneWords.value = countWords(body)
    chars.value = charsOf(state.doc.textBetween(0, state.doc.content.size, '\n\n', ' '))
    scriptEighths.value = scriptFormat.value ? pagesOfScript(body) : null
    proseChars.value = bookChars() ? proseOf(body) : 0
    sheetLines.value = onSheets() ? linesOf(body) : 0
  }
  selection.value = sel ? countWords(sel) : 0
  selChars.value = charsOf(sel ?? '')
}
function soon() {
  clearTimeout(timer)
  timer = setTimeout(count, 250)
}
watch(
  () => props.editor,
  (ed, old) => {
    old?.off('transaction', soon)
    ed?.on('transaction', soon)
    count()
  },
  { immediate: true },
)
watch(() => props.scene, count)
onBeforeUnmount(() => {
  clearTimeout(timer)
  props.editor?.off('transaction', soon)
})

watch(scriptFormat, () => count())
function pagesOfScript(body: string): number {
  return scriptPages(body, scriptPage(scriptStyle(scriptFormat.value ?? ''))).eighths
}
const target = computed(() => (node.value ? sceneInfo(node.value).target : null))
/**
 * The print preset the pages unit follows: the one chosen in Publish when it prints, else the KDP
 * paperback, with the project's changes. Read when Write opens and when the project changes:
 * Publish and Write are never shown together, so a trim chosen in Publish shows on return.
 */
const print = shallowRef<CompileSettings | null>(null)
let printRun = 0
watch(
  () => workspace.vault,
  (v) => {
    const mine = ++printRun
    if (!v) {
      print.value = null
      return
    }
    void printSettings(v).then(
      (s) => {
        if (mine === printRun) print.value = s
      },
      () => undefined,
    )
  },
  { immediate: true },
)
const pagesOf = (words: number) =>
  print.value && words > 0 ? estimatePages(words, print.value) : null
/** What the count shows, from the editor settings; anything unknown reads as words. */
const units = computed<readonly CountUnit[]>(() =>
  japanese.value ? JAPANESE_UNITS : WESTERN_UNITS,
)
/** A choice made in another language, as Japanese counts it, and back. */
const SAME: Partial<Record<CountUnit, CountUnit>> = {
  words: 'charactersNoSpaces',
  characters: 'charactersNoSpaces',
  bookWords: 'bookCharacters',
  pages: 'genko',
  genko: 'pages',
  bookGenko: 'bookWords',
}
const unit = computed<CountUnit>(() => {
  const u = ui.editor.countShows
  return units.value.includes(u) ? u : (SAME[u] ?? units.value[0]!)
})
const nextUnit = computed(
  () => units.value[(units.value.indexOf(unit.value) + 1) % units.value.length]!,
)
function cycle() {
  ui.setEditor({ countShows: nextUnit.value })
}
watch(unit, (u) => {
  if (u === 'bookCharacters' || u === 'genko' || u === 'bookGenko') count()
})

/** The manuscript's scenes and pages, what the book's words count (the vault's `words`). */
function manuscriptLeaves(): { id: string; words: number }[] {
  const v = workspace.vault
  if (!v) return []
  const out: { id: string; words: number }[] = []
  const walk = (n: typeof v.manuscript) => {
    for (const c of n.children) {
      if (c.kind === 'folder') walk(c)
      else out.push(c)
    }
  }
  walk(v.manuscript)
  return out
}
/** Each saved scene's characters, kept with the text they were counted from. */
const charCache = new Map<string, { body: string; n: number }>()
function savedChars(id: string): number {
  const body = workspace.vault?.bodyOf(id) ?? ''
  const had = charCache.get(id)
  if (had && had.body === body) return had.n
  const n = proseOf(body)
  charCache.set(id, { body, n })
  return n
}
/**
 * The whole book's words and characters, as saved, with the scene in view counted as it is typed
 * (the saves come a moment after). Characters with spaces, as publishers and contests ask.
 */
const bookTotals = computed(() => {
  void workspace.version
  const u = unit.value
  if (u !== 'bookWords' && u !== 'bookCharacters') return null
  const leaves = manuscriptLeaves()
  const here = props.scene ? leaves.find((l) => l.id === props.scene) : undefined
  if (u === 'bookWords') {
    const saved = workspace.vault?.words ?? 0
    return Math.max(0, saved - (here?.words ?? 0) + (here ? sceneWords.value : 0))
  }
  let total = 0
  for (const l of leaves) total += l === here ? proseChars.value : savedChars(l.id)
  return total
})
/** The whole book on manuscript paper, the scene in view as it is typed. */
const lineCache = new Map<string, { body: string; n: number }>()
const bookSheets = computed(() => {
  void workspace.version
  if (unit.value !== 'bookGenko') return 0
  let total = 0
  for (const l of manuscriptLeaves()) {
    if (l.id === props.scene) {
      total += sheetLines.value
      continue
    }
    const body = workspace.vault?.bodyOf(l.id) ?? ''
    let had = lineCache.get(l.id)
    if (!had || had.body !== body) lineCache.set(l.id, (had = { body, n: linesOf(body) }))
    total += had.n
  }
  return gridPages(total)
})
/** About 500 characters a minute, the usual silent reading pace in Japanese. */
const READING_PACE_JA = 500
/** About 230 words a minute, the usual silent reading pace for fiction. */
const READING_PACE = 230
const shown = computed(() => {
  const w = sceneWords.value
  // A script counts in pages, eighths and all (1 page is about a minute on screen).
  const e = scriptEighths.value
  if (e !== null && !selection.value) {
    if (unit.value === 'words' || unit.value === 'pages')
      return t('count.shows.scriptPages', { n: eighthsLabel(e) }, e <= 8 ? 1 : 2)
    if (unit.value === 'reading') {
      const min = e ? Math.max(1, scriptMinutes(e / 8)) : 0
      return t('count.shows.screenTime', { n: n(min) }, min)
    }
  }
  switch (unit.value) {
    case 'bookWords': {
      const b = bookTotals.value ?? 0
      return t('count.shows.bookWords', { n: n(b) }, b)
    }
    case 'bookCharacters': {
      const b = bookTotals.value ?? 0
      return t('count.shows.bookCharacters', { n: n(b) }, b)
    }
    case 'characters':
      return selection.value
        ? t(
            'count.selectedOfChars',
            { sel: n(selChars.value.all), n: n(chars.value.all) },
            chars.value.all,
          )
        : t('count.shows.characters', { n: n(chars.value.all) }, chars.value.all)
    case 'charactersNoSpaces':
      return selection.value
        ? t(
            'count.selectedOfSolid',
            { sel: n(selChars.value.solid), n: n(chars.value.solid) },
            chars.value.solid,
          )
        : t('count.shows.charactersNoSpaces', { n: n(chars.value.solid) }, chars.value.solid)
    case 'reading': {
      const min = w
        ? Math.max(
            1,
            Math.round(japanese.value ? chars.value.solid / READING_PACE_JA : w / READING_PACE),
          )
        : 0
      return t('count.shows.reading', { n: n(min) }, min)
    }
    case 'pages': {
      const p = pagesOf(w) ?? Math.ceil(w / 250)
      return t('count.shows.pages', { n: n(p) }, p)
    }
    case 'genko': {
      const p = gridPages(sheetLines.value)
      return t('count.shows.genko', { n: n(p) }, p)
    }
    case 'bookGenko':
      return t('count.shows.bookGenko', { n: n(bookSheets.value) }, bookSheets.value)
    case 'none':
      return ''
    default:
      return selection.value
        ? t('count.selectedOf', { sel: n(selection.value), n: n(w) }, w)
        : t('count.shows.words', { n: n(w) }, w)
  }
})
const nextHint = computed(() =>
  nextUnit.value === 'none'
    ? t('count.hide')
    : t('count.next', { what: t(`count.units.${nextUnit.value}`) }),
)
watchEffect(() => {
  phoneCount.value = !countAway.value
    ? null
    : props.chapterWords != null
      ? { text: t('chapterPage.words', { n: n(props.chapterWords) }, props.chapterWords) }
      : props.live
        ? { text: shown.value || t('count.shows.none'), next: cycle }
        : null
})
onBeforeUnmount(() => (phoneCount.value = null))
/** Progress to the scene's target, for the ring: its circumference and how much of it is drawn. */
const RING = 2 * Math.PI * 5
const share = computed(() => (target.value ? Math.min(1, sceneWords.value / target.value) : 0))
</script>

<template>
  <div class="word-count" data-testid="word-count">
    <!-- The left end: Shiro reading scenes in the background, quiet unless there is something to
         say, then whether the text is safe, as a status line (2026-12-05: bottom left,
         apart from the count). Focus keeps it in its corner (FocusCorner). -->
    <div class="start">
      <ReadingSign v-if="!ui.focus && !ai.toolsOff" :scene="scene" />
      <SaveStatus v-if="!ui.focus && saveShown && chapterWords == null" inline />
    </div>
    <div v-if="chapterWords != null" class="middle">
      <span v-if="!countAway" class="words still" data-testid="word-count-chapter">{{
        t('chapterPage.words', { n: n(chapterWords) }, chapterWords)
      }}</span>
    </div>
    <div v-else class="middle">
      <button
        v-if="live && !countAway"
        type="button"
        class="words"
        :class="{
          selecting: selection && !['none', 'bookWords', 'bookCharacters'].includes(unit),
          hidden: unit === 'none',
        }"
        :title="nextHint"
        :aria-label="
          unit === 'none' ? `${t('count.shows.none')}. ${nextHint}` : `${shown}. ${nextHint}`
        "
        data-testid="word-count-cycle"
        :data-unit="unit"
        @click="cycle"
      >
        <span v-if="unit === 'none'" class="dot" aria-hidden="true" />
        <template v-else>{{ shown }}</template>
      </button>
      <svg
        v-if="live && target"
        class="target-ring"
        :class="{ reached: share >= 1 }"
        viewBox="0 0 14 14"
        role="progressbar"
        :aria-label="t('count.target')"
        :aria-valuetext="t('progress.words', { words: n(sceneWords), target: n(target) })"
        aria-valuemin="0"
        :aria-valuemax="target"
        :aria-valuenow="Math.min(sceneWords, target)"
      >
        <title>{{ t('progress.words', { words: n(sceneWords), target: n(target) }) }}</title>
        <circle class="track" cx="7" cy="7" r="5" />
        <circle
          class="fill"
          cx="7"
          cy="7"
          r="5"
          :stroke-dasharray="RING"
          :stroke-dashoffset="RING * (1 - share)"
          transform="rotate(-90 7 7)"
        />
      </svg>
      <FirstWords v-if="live && firstWords" :pill="firstWords" />
    </div>
    <!-- In focus the sprint and the goal live in the ensō, and focus is for writing only. -->
    <div v-if="!ui.focus && chapterWords == null" class="end">
      <!-- On a phone the way of working and the sprint's setup are in the header's ⋯ menu. -->
      <Teleport to="#write-title-tools" defer>
        <SprintControl v-if="sprintShown" v-model:open="sprintOpen" />
      </Teleport>
      <GoalPopover v-if="goalSet && !templateEdit.active" />
      <ModeMenu v-if="!phone" compact />
    </div>
  </div>
</template>

<style scoped>
/* Three columns, the outer two equal, so the count sits in the middle of the sheet whatever the right
   end holds. */
.word-count {
  flex: none;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 0 var(--space-3) 0 20px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.start,
.middle,
.end {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.end {
  justify-self: end;
  gap: 10px;
}
/* While an on-screen keyboard is up, only the text and the row of keys. */
.keyboard-open .word-count {
  display: none;
}
/* A phone has no room to centre the count between two equal ends: it keeps to the left, after the
   reading sign, and the sprint, goal and mode keep to the right. */
@media (max-width: 699px) {
  .word-count {
    grid-template-columns: auto auto 1fr;
    gap: 4px;
    padding: 0 var(--space-3) 0 var(--space-2);
  }
  /* The count is in the header's Tools: a line with nothing left on it takes no room. */
  .word-count:not(:has(button, svg)) {
    display: none;
  }
  .middle {
    justify-self: start;
  }
}
.words {
  padding: 3px 7px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.words.still {
  cursor: default;
}
.words.selecting {
  color: var(--ink-muted);
}
.words.hidden {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  min-height: 22px;
}
.dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}
.words:hover {
  background: var(--hover);
  color: var(--ink);
}
.words:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 1px;
}
.target-ring {
  flex: none;
  width: 14px;
  height: 14px;
}
.target-ring circle {
  fill: none;
  stroke-width: 2;
}
.target-ring .track {
  stroke: var(--line-strong);
}
.target-ring .fill {
  stroke: var(--ink-faint);
  stroke-linecap: round;
  transition: stroke-dashoffset 0.3s;
}
.target-ring.reached .fill {
  stroke: var(--vermilion);
}
@media (prefers-reduced-motion: reduce) {
  .target-ring .fill {
    transition: none;
  }
}
</style>
