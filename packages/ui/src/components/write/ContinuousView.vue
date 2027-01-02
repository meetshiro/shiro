<script setup lang="ts">
import { pageAxis, type PageAxis } from '../../composables/pageAxis'
import {
  bookOf,
  bookPages,
  fieldsOf,
  hiddenFromShiro,
  inCollection,
  passCoverage,
  isScriptFormat,
  readBookPenName,
  readPublish,
  sceneFormat,
  spellingOf,
  thirdLens,
  typeOf,
  partTitle,
  type BinderNode,
} from '@shiro/core'
import {
  sceneRange,
  setAiProposals,
  setComments,
  type SceneSource,
  type SectionBreak,
  type SpellChecker,
  type CompareWith,
} from '@shiro/editor'
import type { Editor } from '@tiptap/core'
import { Eye, Lock, Plus } from 'lucide-vue-next'
import { usePreferredReducedMotion } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { useAuthorship } from '../../composables/useAuthorship'
import { useRevisions } from '../../composables/useRevisions'
import { useLive } from '../../composables/useLive'
import { useBoard } from '../../composables/useBoard'
import { useBookNames } from '../../composables/useBookNames'
import { useReferences } from '../../composables/useReferences'
import { useLinks } from '../../composables/useLinks'
import { useProjectRole, type Can } from '../../composables/useProjectRole'
import { useScenesSession } from '../../composables/useScenesSession'
import { useSceneMenu } from '../../composables/useSceneMenu'
import { useAiStore } from '../../stores/ai'
import { useAlternativesStore } from '../../stores/alternatives'
import { useCommentsStore } from '../../stores/comments'
import { useShiroStore } from '../../stores/shiro'
import { useGrammarStore } from '../../stores/grammar'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { usePublishStore } from '../../stores/publish'
import { useStructuresStore } from '../../stores/structures'
import StructureChips from './StructureChips.vue'
import InlineValue from '../base/InlineValue.vue'
import BookLeaves from './BookLeaves.vue'
import { useBookPages } from '../../composables/useBookPages'
import { useCoverUrl } from '../../composables/useCoverUrl'
import SceneEditor, { type SceneCommand } from './SceneEditor.vue'

/**
 * Write's continuous view (Scrivenings): the whole manuscript, or a collection, in one scrolling
 * editor. Each scene is a page at least as tall as the sheet, headed by its title as one scene
 * alone shows it, with a button that opens the scene on its own. Every edit saves back to its own
 * scene's file. Find, ghost text, comments and rewrites work across the scenes.
 *
 * The whole book opens on its title page: the book's kind, its title and its author, as the book
 * will print them. A new book's title page on Home grows into it (`ui.arrival`). The caret is
 * kept per book, so the book opens again where the writer left it.
 */
export type Scope = 'book' | `chapter:${string}` | `collection:${string}`

const props = defineProps<{
  scope: Scope
  /** The scene to put the caret in once the text is ready. */
  anchor: string | null
  /**
   * False when the anchor is only the book's first scene, not a scene the address asked for (the
   * rail's Write, coming back from another lens): the book then opens where the writer left it.
   */
  anchorAsked?: boolean
  lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  spell: SpellChecker | null
  research: boolean
  shared: boolean
  /**
   * `title`: open on the title page, whatever caret the book kept. `text`: on the anchor's words,
   * never the title page (With AI's first draft, whose page follows Shiro's words: held on the
   * title page, it was pulled back up there as the words began, 2026-12-04).
   */
  start?: 'title' | 'text'
  /** Compare while writing: a take's text, its differences marked in its scene. */
  compareWith?: CompareWith | null
}>()
const emit = defineEmits<{
  /** The scene the caret is in, which Shiro reads and writes. */
  current: [id: string | null]
  /** Commands that reach beyond the text: open a scene alone, new scenes, snapshots, Cite. */
  command: [c: SceneCommand]
  say: [text: string]
  /** A passage cut to the stash, and the scene it came from. */
  stash: [markdown: string, scene: string | null]
  /** The title page came into view, or left it. */
  title: [inView: boolean]
  /** The scene on screen once the caret is scrolled out of sight; null while the caret shows. */
  viewing: [id: string | null]
  /** A scene's moments or headings may have changed (moments.ts). */
  marks: []
  /** The caret moved or the text changed: the outline's moment or heading may be another one. */
  place: []
  /** Listen on the selection bar: read aloud from the selection, or the caret. */
  listen: []
}>()
const { t } = useI18n()
const workspace = useWorkspaceStore()
const ui = useUiStore()
const grammarStore = useGrammarStore()
const shiro = useShiroStore()
const comments = useCommentsStore()
const ai = useAiStore()

const authorship = useAuthorship({ continuous: true })
const revisions = useRevisions({ continuous: true })
const live = useLive()
watch(
  () => live.on.value,
  () => void load(),
)
/** The scene in view a saved id belongs to (a first save may have given it a new one). */
const sourceOf = (id: string) =>
  sources.value?.find((x) => x.id === id || session.idOf(x.id) === id)
const alts = useAlternativesStore()
const session = useScenesSession(() => workspace.vault, {
  // A scene with an alternative open shows that alternative here too, and saves into it.
  alternativeOf: (id) => alts.openFor(id)?.id ?? null,
  live: {
    has: (id) => !!live.textFor(id),
    body: (id) => {
      const s = sourceOf(id)
      return s ? (editor.value?.liveBody(s.id) ?? null) : null
    },
    text: (id) => {
      const s = sourceOf(id)
      return s ? (editor.value?.liveText(s.id) ?? null) : null
    },
  },
  names: () => ({
    day: t('write.snapshotName.day'),
    writing: t('write.snapshotName.writing'),
    shrink: t('write.snapshotName.shrink'),
    theirs: t('write.snapshotName.theirs'),
    recovered: t('write.snapshotName.recovered'),
  }),
  onMerged(_id, r) {
    emit(
      'say',
      r.conflicts
        ? t('write.coMergedConflicts', { n: r.conflicts }, r.conflicts)
        : t('write.coMerged'),
    )
    // Show what came in, once nothing typed waits.
    if (!session.pending().size) void load()
  },
  onSaved(id) {
    const section = sources.value?.find((s) => session.idOf(s.id) === id)?.id ?? id
    void authorship.saved(id, section, editor.value?.people(section) ?? undefined)
    void revisions.saved(id, section)
    workspace.touch()
    workspace.editorSaved(id)
    void workspace.refreshToday()
  },
})

const { collections } = useBoard()

/** The scenes in view, in reading order, and what to call them. */
const members = computed<{ title: string; scenes: BinderNode[] }>(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return { title: '', scenes: [] }
  if (props.scope === 'book') return { title: v.manuscript.title, scenes: v.scenes() }
  if (props.scope.startsWith('chapter:')) {
    const folder = v.node(props.scope.slice('chapter:'.length))
    return folder?.kind === 'folder'
      ? { title: folder.title, scenes: v.scenes(folder) }
      : { title: '', scenes: [] }
  }
  const c = collections.value.find((x) => x.id === props.scope.slice('collection:'.length))
  if (!c) return { title: '', scenes: [] }
  const covers = passCoverage(v)
  const fields = fieldsOf(v)
  return {
    title: c.name,
    scenes: v.scenes().filter((n) => inCollection(n, c, v.bodyOf(n.id), fields, covers)),
  }
})
const ids = computed(() => members.value.scenes.map((s) => s.id))

/**
 * The whole book's pages the writer writes (core pages.ts), before and after the story: each opens
 * a page of its own in the text, a dedication or epigraph set as it prints. Pages switched off and
 * those Shiro makes (BookLeaves) are not in the text.
 */
const written = computed<{ front: BinderNode[]; back: BinderNode[]; kind: Map<string, string> }>(
  () => {
    void workspace.version
    const v = workspace.vault
    const kind = new Map<string, string>()
    if (!v || props.scope !== 'book') return { front: [], back: [], kind }
    const all = bookPages(v)
    const side = (list: typeof all.front) =>
      list
        .filter((p) => !p.made && !p.off)
        .flatMap((p) => {
          const scenes = p.node.kind === 'folder' ? v.scenes(p.node) : [p.node]
          for (const s of scenes) kind.set(s.id, p.node.kind === 'folder' ? 'page' : p.kind)
          return scenes
        })
    return { front: side(all.front), back: side(all.back), kind }
  },
)
const pageIds = computed(() => [...written.value.front, ...written.value.back].map((s) => s.id))

/**
 * The whole book: the part and chapter headings each scene opens, as a printed book has them. A
 * part is a page of its own, a chapter opens lower on its page; each says its number above its
 * title when the title doesn't ("Chapter 28" over "The guard"). A chapter or part with no scene
 * yet shows over the next one that has one.
 */
const breaks = computed<Map<string, SectionBreak[]>>(() => {
  void workspace.version
  const out = new Map<string, SectionBreak[]>()
  const v = workspace.vault
  if (!v || props.scope !== 'book') return out
  const numbers = v.chapterNumbers()
  let waiting: SectionBreak[] = []
  const add = (folder: BinderNode, kind: SectionBreak['kind'], label: string) =>
    waiting.push({
      kind,
      id: folder.id,
      title: folder.title || t('write.untitled'),
      ...(label && label !== folder.title ? { label } : {}),
    })
  const opens = (scenes: BinderNode[]) => {
    const first = scenes[0]
    if (!first || !waiting.length) return
    out.set(first.id, [...(out.get(first.id) ?? []), ...waiting])
    waiting = []
  }
  const chapter = (c: BinderNode) => {
    const n = numbers.get(c)
    add(c, 'chapter', n ? v.chapterTitle(n) : '')
    opens(v.scenes(c))
  }
  let parts = 0
  for (const item of v.outline().items) {
    if (item.kind === 'chapter') chapter(item.node)
    else if (item.kind === 'part') {
      add(item.part.node, 'part', partTitle(v.project.language, ++parts))
      // What the part holds, in reading order: its heading opens whichever comes first.
      for (const x of item.part.items) {
        if (x.kind === 'chapter') chapter(x.node)
        else opens([x.node])
      }
    }
  }
  return out
})
const breaksOf = (id: string) => breaks.value.get(id) ?? []
const breaksKey = computed(() => JSON.stringify([...breaks.value]))
// Renamed, renumbered or moved: the headings follow, the text untouched (a move rebuilds the view).
watch(breaksKey, () => {
  if (!sources.value) return
  for (const s of sources.value) s.breaks = breaksOf(s.id)
  editor.value?.setBreaks((id) => breaksOf(session.idOf(id)))
})
const sceneMenu = useSceneMenu()

const sources = shallowRef<SceneSource[] | null>(null)
const editorKey = ref(0)
const current = ref<string | null>(null)
const editor = ref<InstanceType<typeof SceneEditor>>()
/** Set when the view opens, so the caret goes to the anchor scene once (not on reloads). */
let anchorOnReady = true
/** A scene just added, to take the caret once the view has it. */
let expected: string | null = null
/** The scene expected is to be named first: its header takes the caret, not its text. */
let expectTitle = false

/** A scene written in Fountain (a screenplay or stage play): its format, for the editor. */
function ownScript(s: BinderNode): { format?: string } {
  const v = workspace.vault
  if (!v) return {}
  const f = sceneFormat(s.meta, bookOf(v.project, v.series))
  return isScriptFormat(f) ? { format: f } : {}
}

/**
 * Where the writer was in a view being made again, put back once the new one is ready: the
 * caret, whether the text had the keys, and the page. `caretTop` is how far down the page the
 * caret's line showed, when it showed: the page is put back by it, since what is above the line
 * may be taller or shorter in the new view (a scene added there). Else the scroll as it was.
 */
let place: {
  scene: string
  offset: number
  focused: boolean
  scroll: number
  caretTop: number | null
} | null = null
/**
 * The page as the writer last saw it: the scroll, and how far down it the caret's line showed.
 * Noted in the frame after the caret or the page moves, while the page is at rest. Measured when
 * the view is about to be made again, the scenes above (laid out only when near the screen) may
 * be counted at another height, and the line was found hundreds of pixels from where it showed.
 */
let lastSeen: { scroll: number; caretTop: number | null } | null = null
let seenFrame = 0
let seenScroller: HTMLElement | null = null
function seeSoon() {
  if (seenFrame || typeof requestAnimationFrame !== 'function') return
  seenFrame = requestAnimationFrame(() => {
    seenFrame = 0
    const view = editor.value?.editor?.view
    const page = pageAxis(view)
    if (!view || !page) return
    const scroller = page.el
    if (scroller !== seenScroller) {
      seenScroller?.removeEventListener('scroll', seeSoon)
      scroller.addEventListener('scroll', seeSoon, { passive: true })
      seenScroller = scroller
    }
    lastSeen = { scroll: page.pos, caretTop: caretTopIn(view, page) }
    // The page read, not only the caret: kept for the next time the book opens.
    keepSoon()
  })
}
onBeforeUnmount(() => {
  cancelAnimationFrame(seenFrame)
  seenScroller?.removeEventListener('scroll', seeSoon)
})
/** How far down the scroller the caret's line shows, or null when it is out of sight. */
function caretTopIn(view: Editor['view'], page: PageAxis): number | null {
  try {
    // The side before the caret: at the end of a scene, the side after it is the next scene's.
    const c = view.coordsAtPos(view.state.selection.head, -1)
    const top = page.startOf(c)
    return page.endOf(c) > 0 && top < page.shown ? top : null
  } catch {
    return null
  }
}

/** Counts the calls to `load`: one that is no longer the last leaves the view to the last. */
let loads = 0
async function load() {
  const v = workspace.vault
  if (!v) return
  const mine = ++loads
  const list = [...written.value.front, ...members.value.scenes, ...written.value.back]
  // The scenes in view by the ids they have now: a first save gives a file a new one.
  const idNow = new Map((sources.value ?? []).map((s) => [s.id, session.idOf(s.id)]))
  const was = editor.value?.editor?.view
  const seen = lastSeen ?? {
    scroll: pageAxis(was)?.pos ?? 0,
    caretTop: null,
  }
  const { bodies, recovered } = await session.load(list.map((s) => s.id))
  // Two reasons to make the view again can come in one tick (a scene added changes both the
  // list of scenes and the list of alternatives open in them). Each call read the same view
  // before it waited; were both to finish, the second would find the first one's new editor,
  // with no caret to keep, and make it again with the writer at the top of the scene.
  if (mine !== loads) {
    if (recovered.length) {
      emit('say', t('write.recovered'))
      void session.flush()
    }
    return
  }
  // The view is made again under the writer (a scene added or moved elsewhere, a scene's first
  // save, a change from outside): they keep their place, at the same letter of the same scene,
  // the page where it was. Without it the caret went to the start of the scene, or to the top of
  // the book, and the next words were typed there.
  const ed = editor.value
  const caret = ed?.caret()
  const view = ed?.editor?.view
  place =
    caret && view && view === was
      ? {
          scene: idNow.get(caret.scene) ?? caret.scene,
          offset: caret.offset,
          focused: view.hasFocus(),
          ...seen,
        }
      : null
  sources.value = list.map((s) => {
    const page = written.value.kind.get(s.id)
    return {
      id: s.id,
      title: s.title || t('write.untitled'),
      auto: !!workspace.vault?.sceneNaming(s),
      markdown: bodies.get(s.id) ?? '',
      breaks: breaksOf(s.id),
      alternative: shownAlternative(s.id),
      ...(page ? { page } : ownScript(s)),
    }
  })
  editorKey.value++
  if (recovered.length) {
    emit('say', t('write.recovered'))
    void session.flush()
  }
}
/** The alternative a scene's section was loaded with, named for the line above its title. */
function shownAlternative(id: string) {
  const alt = session.shownAlt(id)
  const a = alt ? alts.listFor(id).find((x) => x.id === alt) : null
  return a ? { name: a.name, book: alts.inBook(id)?.name ?? '' } : null
}
/** Which alternative each scene in the view has open: a change shows the other text. */
const openedHere = computed(() =>
  ids.value.map((id) => `${id}:${alts.openFor(id)?.id ?? ''}`).join('\n'),
)
watch(openedHere, () => void load())
// An alternative's text changed outside its section (Shiro, an agent): read it again.
watch(
  () => alts.textChanged,
  () => reloadFromDisk(false),
)
// Scenes added, removed or moved: rebuild the view, once what was typed is saved.
watch(
  // A scene set to a script format (or back to prose) is read again as such.
  () =>
    `${ids.value.join('\n')}|${pageIds.value.join('\n')}|${members.value.scenes.map((s) => ownScript(s).format ?? '').join(',')}`,
  () => void load(),
  { immediate: true },
)
// A new spelling (a co-author, Publish beside the text): typing follows it (Quebec's spacing), so
// the view starts again on what was saved.
const spelling = computed(() => {
  void workspace.version
  return workspace.vault ? spellingOf(workspace.vault.project) : null
})
watch(spelling, () => void load())

/** The caret moved or the text changed: Write follows it, and the place on the page is noted. */
function onPlace() {
  emit('place')
  seeSoon()
}
function onReady(ed: Editor) {
  // A new editor: where the last one stood on the page is not this one's place.
  lastSeen = null
  void authorship.restore(ed, sources.value?.map((s) => s.id) ?? [])
  void revisions.restore(ed, sources.value?.map((s) => s.id) ?? [])
  const list = ids.value.flatMap((id) => shiro.proposalsIn(id))
  if (list.length) setAiProposals(ed.view, list)
  if (anchors.value.length) setComments(ed.view, anchors.value, comments.active)
  const opening = anchorOnReady && !expected
  let target = expected ?? (anchorOnReady ? props.anchor : current.value)
  let at: 'start' | number = 'start'
  // The book opens where the writer left it, unless a link asks for a scene of its own. The rail
  // and the lens keys name no scene: Write's anchor is then only the first one, and coming back
  // from World or the Board put the writer at the top of the book (2026-12-21).
  const kept = opening && props.start !== 'title' ? keptCaret() : null
  const asked = props.anchorAsked !== false ? props.anchor : null
  const keep = !!kept && ids.value.includes(kept.scene) && (!asked || asked === kept.scene)
  if (kept && keep) {
    target = kept.scene
    at = kept.offset
  }
  // And on the page as it showed: the same words at the same height, not the caret's line centred.
  const page = keep ? (kept?.top ?? null) : null
  // Made again while open: back where the writer was (see `load`), not at the scene's start.
  const back = !opening && !expected && place && ids.value.includes(place.scene) ? place : null
  place = null
  if (back) {
    target = back.scene
    at = back.offset
  }
  anchorOnReady = false
  const naming = expected !== null && expectTitle
  expected = null
  expectTitle = false
  if (!target && opening && props.scope === 'book') target = ids.value[0] ?? null
  // A book opening at its first words, or on its title page, shows the title page above them.
  const onTitle =
    opening &&
    !page &&
    props.scope === 'book' &&
    props.start !== 'text' &&
    (props.start === 'title' || (at === 'start' && target === ids.value[0]))
  if (target && ids.value.includes(target)) {
    const section = sources.value?.find((x) => session.idOf(x.id) === target)?.id ?? target
    requestAnimationFrame(() => {
      if (page && !back) {
        editor.value?.showScene(section, at, false, !naming)
        const view = editor.value?.editor?.view
        const axis = pageAxis(view)
        if (!view || !axis) return
        const settle = () => {
          if (!view.isDestroyed) toPageTop(view, axis, page)
        }
        settle()
        // Again once the scenes around it are laid out, then the place is noted afresh.
        requestAnimationFrame(() => {
          settle()
          requestAnimationFrame(() => {
            settle()
            seeSoon()
          })
        })
        return
      }
      if (back) {
        // The caret where it was, taking the keys only if the text had them; its line brought
        // into view when it was in view.
        editor.value?.showScene(section, at, back.caretTop !== null, back.focused)
        const view = editor.value?.editor?.view
        const axis = pageAxis(view)
        if (!view || !axis) return
        // The page as it was: the caret's line as far down it as before, or the same scroll.
        const settle = () => {
          if (view.isDestroyed) return
          if (back.caretTop === null) return void (axis.pos = back.scroll)
          try {
            const c = view.coordsAtPos(view.state.selection.head, -1)
            axis.by(axis.startOf(c) - back.caretTop)
          } catch {
            // No place for the caret yet: the next frame has one.
          }
        }
        settle()
        // Again once the scenes around it are laid out, then the place is noted afresh.
        requestAnimationFrame(() => {
          settle()
          requestAnimationFrame(() => {
            settle()
            seeSoon()
          })
        })
        return
      }
      editor.value?.showScene(section, at, !onTitle, !naming)
      if (onTitle) toTitle('auto')
      // A section to be named (docs/specs/2026-11-22-scene-names.md): its header, selected.
      if (naming) {
        const input = root.value?.querySelector<HTMLInputElement>(
          `.scene-heading[data-scene="${CSS.escape(section)}"]`,
        )
        input?.focus()
        input?.select()
      }
    })
  }
  if (props.start === 'title') {
    const { at: _at, ...rest } = route.query
    void _at
    void router.replace({ query: rest })
  }
  pickMarker()
  pickFound()
}

const route = useRoute()
const router = useRouter()
/**
 * A marker opened from the book's list (`q`, and `mk`: which of those showing these words): it is
 * selected once its scene is in view.
 */
function pickMarker() {
  const { q, mk, ...rest } = route.query
  const scene = props.anchor
  if (typeof q !== 'string' || typeof mk !== 'string' || !scene || !ids.value.includes(scene))
    return
  const section = sources.value?.find((x) => session.idOf(x.id) === scene)?.id ?? scene
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      editor.value?.selectMarker(q, Number(mk) || 0, section)
      void router.replace({ query: rest })
    }),
  )
}

/**
 * Opened from search across the project (`find`, and `fi`: which occurrence of those words, as it
 * reads): the words are lit in their scene once it is in view, the caret after them.
 */
let finding: string | null = null
function pickFound() {
  const { find, fi, ...rest } = route.query
  // The route's scene: the anchor follows it only once Write has been drawn again.
  const scene = typeof route.query.scene === 'string' ? route.query.scene : props.anchor
  if (typeof find !== 'string' || !find || !scene || !ids.value.includes(scene)) return
  if (finding === find) return
  finding = find
  const section = sources.value?.find((x) => session.idOf(x.id) === scene)?.id ?? scene
  // After the scene is shown (onReady and the anchor's watcher scroll to it first).
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      finding = null
      if (!editor.value?.spotText(find, Number(fi ?? 0) || 0, section))
        editor.value?.showScene(section)
      void router.replace({ query: rest })
    }),
  )
}
watch(
  () => route.query.find,
  () => {
    if (sources.value && editor.value?.editor) pickFound()
  },
)

// A link to a scene already in view (Write showing the whole book or its chapter) scrolls to it.
watch(
  () => props.anchor,
  (id) => {
    if (id && id !== current.value && sources.value && ids.value.includes(id))
      editor.value?.showScene(id)
    if (sources.value) pickMarker()
  },
)

/**
 * Outside changes, or Shiro rewriting a scene: reload. Text typed and not saved yet is saved
 * first, merged with the outside change (what both changed keeps the writer's words, the other
 * version going to the snapshots).
 */
async function reloadFromDisk(external: boolean) {
  const v = workspace.vault
  if (!v || !sources.value) return
  // Live: every bound scene follows its shared text itself; only the others are read again.
  const bound = (id: string) => editor.value?.liveBody(id) != null
  const saved = () => session.state.value === 'saved'
  if (!saved()) {
    if (!external) return
    await session.flush()
    if (!saved()) return
  }
  let changed = false
  for (const s of sources.value) {
    if (!v.node(s.id) || bound(s.id)) continue
    // The writer's own save, read while they typed on: not a change from elsewhere.
    const body = await session.readShown(s.id)
    if (body !== s.markdown && body !== session.base(s.id)) changed = true
  }
  if (!changed) return
  await load()
  if (external) emit('say', t('continuous.changedOutside'))
}
watch(
  () => workspace.externalChange,
  () => reloadFromDisk(true),
)
watch(
  () => workspace.textChange,
  () => reloadFromDisk(false),
)

function onSceneChange(id: string, markdown: string) {
  const s = sources.value?.find((x) => x.id === id)
  if (s) s.markdown = markdown
  session.change(id, markdown)
  if (ui.shiroAfterWords && markdown.trim()) shiroSoon()
}
/** A new book kept Ask Shiro closed: it opens again at the first pause after the first words. */
let shiroTimer: ReturnType<typeof setTimeout> | undefined
function shiroSoon() {
  clearTimeout(shiroTimer)
  shiroTimer = setTimeout(() => {
    if (ui.shiroAfterWords !== workspace.currentId) return
    ui.shiroAfterWords = null
    ui.shiroOpen = true
  }, 2500)
}
onBeforeUnmount(() => clearTimeout(shiroTimer))
function onLive(id: string | null, markdown: string) {
  const s = id ? sources.value?.find((x) => x.id === id) : null
  if (s) s.markdown = markdown
}
function onCurrent(id: string | null) {
  current.value = id
  emit('current', id ? session.idOf(id) : null)
  lookSoon()
}
/** Some scenes could not be held whole: the view is read only, and nothing is saved over them. */
function onLoadFailed(c: { scenes?: string[] }) {
  emit('say', t('continuous.loadFailed', { n: c.scenes?.length ?? 1 }, c.scenes?.length ?? 1))
}
let blockedAt = 0
function onBlocked() {
  // Once in a while, not on every key.
  if (Date.now() - blockedAt < 4000) return
  blockedAt = Date.now()
  emit('say', t('continuous.blocked'))
}

// Locks and roles are per scene: a locked scene, or one the writer's role lets them only read,
// comment on or suggest in, is read only in place while the rest of the view stays editable.
const role = useProjectRole()
const CANS: Can[] = ['view', 'comment', 'suggest', 'edit']
const sceneCan = (id: string): Can => {
  const n = workspace.vault?.node(id)
  return n ? role.can(n.path) : 'view'
}
const readOnlyScene = (id: string) =>
  shiro.isLocked(session.idOf(id)) || sceneCan(session.idOf(id)) !== 'edit'
/** Every scene in view locked: the whole view is read only. */
const locked = computed(() => !!ids.value.length && ids.value.every((id) => shiro.isLocked(id)))
/** The caret is in a scene the writer hid from Shiro: no Shiro in the text there. */
const currentHidden = computed(() => {
  void workspace.version
  return !!current.value && hiddenFromShiro(workspace.vault?.node(current.value))
})
/** Some scenes read only here, the others editable. */
const someReadOnly = computed(() => ids.value.some(readOnlyScene) && !locked.value)
/** The most the writer may do in the view: the editor takes typing where a scene allows it. */
// The most the writer may do on any scene in view. With none in view there is nothing to refuse:
// an empty chapter or collection does not say "You can read this".
const can = computed<Can>(() =>
  members.value.scenes.length
    ? members.value.scenes.reduce<Can>((most, n) => {
        const c = role.can(n.path)
        return CANS.indexOf(c) > CANS.indexOf(most) ? c : most
      }, 'view')
    : 'edit',
)
let readOnlyAt = 0
function onReadOnly(id: string) {
  if (Date.now() - readOnlyAt < 4000) return
  readOnlyAt = Date.now()
  const title = workspace.vault?.node(session.idOf(id))?.title || t('write.untitled')
  emit('say', t('continuous.readOnlyScene', { title }))
}

// Comments on any scene in view are highlighted in the text.
const anchors = computed(() =>
  ids.value
    .flatMap((id) =>
      comments
        .forDoc(id)
        .filter((c) => !c.resolved && c.quote)
        .map((c) => ({ id: c.id, quote: c.quote })),
    )
    .concat(comments.draftAnchors(ids.value)),
)
watch([anchors, () => comments.active], ([list, active]) => editor.value?.comments(list, active))
watch(
  () => comments.active,
  async (id) => {
    const c = id ? comments.list.find((x) => x.id === id) : null
    if (!c || !c.quote || !ids.value.includes(c.doc ?? '')) return
    await nextTick()
    editor.value?.revealComment(c.quote, c.id)
  },
)
function onComment(quote: string, suggest = false) {
  const doc = current.value
  if (!doc || !quote.trim()) return
  comments.start(session.idOf(doc), quote, suggest)
}
function onOpenComment(id: string) {
  comments.active = id
  // Beside the text, the thread opens in the margin; the panel opens only where there is none.
  const c = comments.list.find((x) => x.id === id)
  if (!comments.inMargin(c?.doc)) comments.open = true
}
watch(
  () => ids.value.flatMap((id) => shiro.proposalsIn(id)),
  (list) => editor.value?.proposals(list),
)

const references = useReferences(() => current.value ?? ids.value[0] ?? null)
const linkNames = useLinks().signature
watch([() => workspace.worldVersion, linkNames], () => editor.value?.refresh())

function onView(v: { selection: string; before: string }) {
  keepSoon()
  if (!current.value) return
  // In a scene hidden from Shiro, Shiro knows where the writer is, never what they selected.
  const scene = session.idOf(current.value)
  const hidden = hiddenFromShiro(workspace.vault?.node(scene))
  shiro.focus = {
    view: 'write',
    scene,
    ...(v.selection && !hidden ? { selection: v.selection } : {}),
    ...(v.before && !hidden ? { cursorBefore: v.before } : {}),
  }
}

/** Commands name the scene by the id the files know, which a first save may have changed. */
function onCommand(c: SceneCommand) {
  if (c.name === 'rename-folder') {
    void sceneMenu.rename(c.folder, c.title)
    return
  }
  emit('command', 'scene' in c && c.scene ? { ...c, scene: session.idOf(c.scene) } : c)
}

function onShiro() {
  // The selection goes with the question, as a quote above the message box.
  shiro.quoteSelection()
  ui.run('ask-shiro')
}

/** An empty book with no structure is offered one under its title (10A). */
const structureStore = useStructuresStore()
const wantsStructure = computed(() => {
  void workspace.version
  const v = workspace.vault
  return (
    !!v &&
    can.value === 'edit' &&
    !locked.value &&
    !structureStore.book &&
    thirdLens(typeOf(v.project)) === 'world' &&
    v.words === 0
  )
})
const names = useBookNames()
const count = computed(() => {
  const n = ids.value.length
  return names.value.scene === 'section'
    ? t('continuous.sections', { n }, n)
    : t('continuous.scenes', { n }, n)
})

// ---------------------------------------------------------------- pages as tall as the sheet

const root = ref<HTMLElement>()
/** The height of the sheet's text area, which every scene (and the title page) fills at least. */
const pageHeight = ref(0)
let sized: ResizeObserver | null = null
let scroller: HTMLElement | null = null
onMounted(() => {
  const el = root.value?.closest<HTMLElement>('.ms') ?? root.value?.parentElement ?? null
  scroller = el
  // Captured: a vertical book scrolls inside its own strip, and scrolling does not bubble.
  el?.addEventListener('scroll', lookSoon, { passive: true, capture: true })
  // The writer scrolling lets go of the title page (see toTitle).
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    el?.addEventListener(type, letGo, { passive: true })
  if (!el || typeof ResizeObserver !== 'function') return
  const measure = () => {
    const pad = parseFloat(getComputedStyle(el).paddingTop) || 0
    pageHeight.value = Math.max(0, el.clientHeight - pad)
  }
  sized = new ResizeObserver(measure)
  sized.observe(el)
  measure()
})
onBeforeUnmount(() => {
  sized?.disconnect()
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
    scroller?.removeEventListener(type, letGo)
})

// A scene renamed elsewhere (the outline, a menu, Shiro's renumbering): its header follows,
// unless it is being typed in. A name Shiro gave shows faint, as the placeholder.
watch(
  () =>
    members.value.scenes.map((s) => [s.id, s.title, !!workspace.vault?.sceneNaming(s)] as const),
  (list) => {
    for (const [id, title, auto] of list) {
      const section = sources.value?.find((x) => session.idOf(x.id) === id)?.id ?? id
      const input = root.value?.querySelector<HTMLInputElement>(
        `.scene-heading[data-scene="${CSS.escape(section)}"]`,
      )
      if (!input || document.activeElement === input) continue
      const value = auto ? '' : title
      if (input.value !== value) input.value = value
      if (auto) input.placeholder = title
      else if (input.placeholder !== t('write.untitled')) input.placeholder = t('write.untitled')
    }
  },
)

// ---------------------------------------------------------------- the title page

const titlePage = ref<HTMLElement>()
/** The cover once Publish has one: the whole book's first leaf, before its title page. */
const bookPagesOf = useBookPages()
const cover = computed(() => (props.scope === 'book' ? bookPagesOf.cover.value : null))
const coverUrl = useCoverUrl(cover)
const coverLeaf = ref<HTMLElement>()
function toCover() {
  const id = workspace.currentId
  if (id)
    void router.push({
      name: 'lens',
      params: { projectId: id, lens: 'publish' },
      query: { section: 'cover' },
    })
}
/** Scrolls to a leaf Shiro makes (`cover`, or a made page's id); false when it isn't shown. */
function showPage(id: string): boolean {
  const el = root.value?.querySelector<HTMLElement>(`[data-leaf="${CSS.escape(id)}"]`)
  if (!el) return false
  letGo()
  el.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' })
  return true
}
const titleEl = ref<HTMLElement>()
/** The book's title, renamed where it is read: on its title page, as in Publish › Details. */
async function rename(title: string) {
  const v = workspace.vault
  if (!title || !v) return
  await v.saveProject({ title })
  workspace.touch()
}
const ruleEl = ref<HTMLElement>()
/** The book as its title page names it: its series, title, subtitle and author. */
const book = computed(() => {
  void workspace.version
  const p = workspace.vault?.project
  if (!p) return { series: '', title: '', subtitle: '', author: '' }
  const info = readPublish(p)
  // Its series, with its number in it unless the series leaves its books unnumbered.
  const s = workspace.series
  const n = s && s.file.numbering !== 'none' ? workspace.bookIndex : null
  return {
    series: s ? (n ? t('continuous.seriesBook', { name: s.file.name, n }) : s.file.name) : '',
    title: p.title,
    subtitle: typeof info.subtitle === 'string' ? info.subtitle.trim() : '',
    author: readBookPenName(info.penName)?.name ?? '',
  }
})
// The subtitle is written on the title page, as in Publish › Details; a "+" asks for it until then.
const subtitleEl = ref<InstanceType<typeof InlineValue> | null>(null)
const subtitleOpen = ref(false)
let savingSubtitle = false
async function addSubtitle() {
  subtitleOpen.value = true
  await nextTick()
  void subtitleEl.value?.edit()
}
async function saveSubtitle(subtitle: string) {
  savingSubtitle = true
  try {
    await usePublishStore().saveInfo({ subtitle: subtitle || undefined })
    workspace.touch()
  } finally {
    savingSubtitle = false
    subtitleOpen.value = false
  }
}
const subtitleDone = () => {
  if (!savingSubtitle) subtitleOpen.value = false
}
/** The author is the book's pen name, chosen in Publish › Details. */
function toAuthor() {
  const id = workspace.currentId
  if (id)
    void router.push({
      name: 'lens',
      params: { projectId: id, lens: 'publish' },
      query: { section: 'details' },
    })
}

let seen: IntersectionObserver | null = null
watch(titlePage, (el) => {
  seen?.disconnect()
  seen = null
  if (!el || typeof IntersectionObserver !== 'function') return
  // The sheet's header floats over the top of the text, as `look` counts it: a title page only
  // under it is out of sight. One pixel more, so a scene scrolled up to the header, the title page
  // just touching it, does not count either.
  const box = el.closest<HTMLElement>('.ms')
  const under = box ? parseFloat(getComputedStyle(box).scrollPaddingTop) || 0 : 0
  seen = new IntersectionObserver(
    (list) => {
      const e = list[list.length - 1]
      if (e) showingTitle(e.isIntersecting)
    },
    { root: box, rootMargin: `-${under + 1}px 0px 0px 0px` },
  )
  seen.observe(el)
})
onBeforeUnmount(() => {
  seen?.disconnect()
  if (seen) emit('title', false)
})
/** Whether the title page is what the writer is on: it is while it shows, until they put the caret
 * in a scene (a click or a key in the text), even with the title page still in sight above it. */
let onTitlePage = false
function showingTitle(on: boolean) {
  if (on === onTitlePage) return
  onTitlePage = on
  publish()
}
function intoText(e: Event) {
  if (e.type === 'pointerdown') pressedAt = performance.now()
  if (!onTitlePage || titlePage.value?.contains(e.target as Node)) return
  showingTitle(false)
}

// ---------------------------------------------------------------- the scene on screen

// What the drawer and the outline follow. While the caret is on screen, its scene: the writer is
// writing there. Once they scroll the caret out of sight, the scene (or the title page) across a
// reading line a third of the way down the text; a click or a key brings the caret back in charge.
/** The scene on screen while the caret is out of sight, the title page as 'title'. */
let viewing: string | null = null
let sent: { title: boolean; viewing: string | null } | null = null
function publish() {
  const title = viewing ? viewing === 'title' : onTitlePage
  const scene = viewing && viewing !== 'title' ? session.idOf(viewing) : null
  if (sent?.title !== title) emit('title', title)
  if (sent?.viewing !== scene) emit('viewing', scene)
  sent = { title, viewing: scene }
}
let lookFrame = 0
function lookSoon() {
  if (lookFrame || typeof requestAnimationFrame !== 'function') return
  lookFrame = requestAnimationFrame(() => {
    lookFrame = 0
    look()
  })
}
onBeforeUnmount(() => {
  if (lookFrame) cancelAnimationFrame(lookFrame)
  scroller?.removeEventListener('scroll', lookSoon, { capture: true })
  if (viewing) emit('viewing', null)
})
/**
 * After a press in the text, the caret decides, as soon as the editor has read it. Until then the
 * scenes above may get their real height and move the text: the scene that passes the reading line
 * is not the one the writer pressed, and a box ticked in the drawer went to it.
 */
const PRESS_MS = 200
let pressedAt = -Infinity
let pressTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(pressTimer))
function look() {
  const view = editor.value?.editor?.view
  if (!scroller || !view || !root.value) return
  const box = scroller.getBoundingClientRect()
  // The sheet's header floats over the top of the text.
  const top = box.top + (parseFloat(getComputedStyle(scroller).scrollPaddingTop) || 0)
  const bottom = box.bottom
  const page = pageAxis(view)
  let caretShown = false
  try {
    const c = view.coordsAtPos(view.state.selection.head)
    caretShown = c.bottom > top && c.top < bottom
    if (page?.vertical) caretShown &&= page.endOf(c) > 0 && page.startOf(c) < page.shown
  } catch {
    // No place for the caret yet: the scene on screen decides.
  }
  let next: string | null = null
  if (!caretShown && bottom > top) {
    const line = top + (bottom - top) / 3
    const title = titlePage.value?.getBoundingClientRect()
    if (title && title.bottom > line) next = 'title'
    else {
      const sections = root.value.querySelectorAll<HTMLElement>('section.scene-section[data-scene]')
      for (const el of sections) {
        const r = el.getBoundingClientRect()
        const past = page?.vertical ? page.startOf(r) > page.shown / 3 : r.top > line
        if (past && next) break
        next = el.dataset.scene ?? next
      }
    }
  }
  if (next === viewing) return
  if (next && performance.now() - pressedAt < PRESS_MS) {
    clearTimeout(pressTimer)
    pressTimer = setTimeout(lookSoon, PRESS_MS)
    return
  }
  viewing = next
  publish()
}

/** Scrolls back to the title page, the caret waiting in the first scene. */
function showTitle() {
  const first = sources.value?.[0]?.id
  if (first) editor.value?.showScene(first, 'start', false)
  toTitle(still() ? 'auto' : 'smooth')
  showingTitle(true)
}

/**
 * Scrolls to the title page once the caret has settled in the first scene. The editor takes focus
 * a frame after the caret moves, and WebKit (the Mac app) then scrolls a focused editor to its
 * caret, which left the writer in the first scene with the title page cut off above it. So the
 * title page is scrolled to after that, and once more if something pulled the text away from it
 * before the writer scrolled, clicked or typed.
 */
let titleHold = 0
function letGo() {
  titleHold++
}
function toTitle(behavior: 'auto' | 'smooth') {
  const hold = ++titleHold
  // The cover, when there is one, is the first leaf: the book opens on it, its title page under it.
  const go = (b: 'auto' | 'smooth') =>
    (coverLeaf.value ?? titlePage.value)?.scrollIntoView({ block: 'start', behavior: b })
  const held = () => hold === titleHold && !!titlePage.value && !!scroller
  // Its top edge at or below the top of the text: the whole title page is what shows.
  const shown = () =>
    (titlePage.value?.getBoundingClientRect().top ?? 0) >=
    (scroller?.getBoundingClientRect().top ?? 0) - 1
  // At once, unless it glides: the caret's jump would cut a glide short.
  if (behavior !== 'smooth' || typeof requestAnimationFrame !== 'function') go('auto')
  if (typeof requestAnimationFrame !== 'function') return
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!held()) return
      go(behavior)
      // A jump to the caret later still is put right once the scroll is done.
      window.setTimeout(
        () => {
          if (held() && !shown()) go('auto')
        },
        behavior === 'smooth' ? 900 : 300,
      )
    }),
  )
}

// ---------------------------------------------------------------- where the caret was

/**
 * The top of the page the writer saw: the words at the top of the sheet, as a scene and how far
 * into it, and how far down the sheet their line showed. `start`: the sheet at its top (the
 * title page in view). Kept as words, not as a scroll: the scenes are laid out only near the
 * screen, so a scroll measured once is another place in the book opened again.
 */
type PageTop = 'start' | { scene: string; offset: number; px: number }

const caretKey = () => `shiro.write.caret.${workspace.currentId ?? ''}`
function keptCaret(): { scene: string; offset: number; top: PageTop | null } | null {
  try {
    const v = JSON.parse(localStorage.getItem(caretKey()) ?? 'null') as unknown
    if (!v || typeof v !== 'object') return null
    const { scene, offset, top } = v as Record<string, unknown>
    if (typeof scene !== 'string' || typeof offset !== 'number') return null
    return { scene, offset, top: pageTopOf(top) }
  } catch {
    return null
  }
}
function pageTopOf(v: unknown): PageTop | null {
  if (v === 'start') return v
  if (!v || typeof v !== 'object') return null
  const { scene, offset, px } = v as Record<string, unknown>
  return typeof scene === 'string' && typeof offset === 'number' && typeof px === 'number'
    ? { scene, offset, px }
    : null
}
/** The top of the page as it shows now (`PageTop`), or null with no page to measure. */
function pageTopNow(): PageTop | null {
  const view = editor.value?.editor?.view
  const page = pageAxis(view)
  if (!view || !page) return null
  const scroller = page.el
  if (page.pos < 4) return 'start'
  try {
    const box = scroller.getBoundingClientRect()
    const text = view.dom.getBoundingClientRect()
    // The first words on screen: a point on a chapter's heading gives the place before it, a
    // screen above, which the scenes laid out between then moved (2026-12-21).
    let hit: { pos: number; top: number } | null = null
    if (page.vertical)
      for (let x = 12; !hit && x < page.shown; x += 16) {
        const at = view.posAtCoords({ left: box.right - x, top: box.top + box.height / 2 })
        const from = at ? page.startOf(view.coordsAtPos(at.pos, -1)) : -Infinity
        if (at && from >= -4) hit = { pos: at.pos, top: box.top + from }
      }
    else
      for (let y = Math.max(box.top, text.top) + 8; !hit && y < box.bottom; y += 16) {
        const at = view.posAtCoords({ left: text.left + text.width / 2, top: y })
        const top = at ? view.coordsAtPos(at.pos).top : -Infinity
        if (at && top >= box.top - 4) hit = { pos: at.pos, top }
      }
    if (!hit) return null
    const $pos = view.state.doc.resolve(hit.pos)
    const section = $pos.depth >= 1 ? $pos.node(1) : null
    if (section?.type.name !== 'sceneSection') return null
    const id = String(section.attrs.id)
    const start = $pos.before(1) + 1
    const offset = Math.max(0, hit.pos - start)
    return {
      scene: session.idOf(id),
      offset,
      px: Math.round(hit.top - box.top),
    }
  } catch {
    return null
  }
}
/** Scrolls so the words kept at the top of the page show where they did. */
function toPageTop(view: Editor['view'], page: PageAxis, top: PageTop) {
  if (top === 'start') return void (page.pos = 0)
  const section = sources.value?.find((x) => session.idOf(x.id) === top.scene)?.id ?? top.scene
  const r = sceneRange(view.state, section)
  if (!r) return
  try {
    const pos = Math.min(r.from + top.offset, r.to)
    page.by(page.startOf(view.coordsAtPos(pos, page.vertical ? -1 : 1)) - top.px)
  } catch {
    // No place for those words yet: the next frame has one.
  }
}
let keepTimer: ReturnType<typeof setTimeout> | undefined
function keepCaret() {
  const c = editor.value?.caret()
  if (!c || !workspace.currentId) return
  try {
    localStorage.setItem(
      caretKey(),
      JSON.stringify({
        scene: session.idOf(c.scene),
        offset: Math.max(0, c.offset),
        top: pageTopNow(),
      }),
    )
  } catch {
    // The book opens at its start next time.
  }
}
function keepSoon() {
  clearTimeout(keepTimer)
  keepTimer = setTimeout(keepCaret, 400)
}
onBeforeUnmount(() => {
  clearTimeout(keepTimer)
  keepCaret()
})

// ---------------------------------------------------------------- a new book arriving

const motion = usePreferredReducedMotion()
const still = () => motion.value === 'reduce'
const EASE = 'cubic-bezier(0.3, 0, 0.1, 1)'
const arriving = ref(false)

/**
 * A new book's title page was on Home a moment ago: Write's sheet grows out of it, its title and
 * rule settle where the book's title page has them, and the rest of the desk comes in around.
 */
function arrive() {
  const a = ui.arrival
  if (!a) return
  ui.arrival = null
  const title = titleEl.value
  const rule = ruleEl.value
  const sheet = titlePage.value?.closest<HTMLElement>('section.sheet')
  if (a.project !== workspace.currentId || Date.now() - a.at > 8000 || still()) return
  if (!title || !rule || !sheet) return
  const s1 = sheet.getBoundingClientRect()
  if (!s1.width || !s1.height) return
  const sx = a.page.width / s1.width
  const sy = a.page.height / s1.height
  const timing = { duration: 720, easing: EASE }
  sheet.animate(
    [
      {
        transformOrigin: '0 0',
        transform: `translate(${a.page.left - s1.left}px, ${a.page.top - s1.top}px) scale(${sx}, ${sy})`,
      },
      { transformOrigin: '0 0', transform: 'none' },
    ],
    timing,
  )
  // Inside the moving sheet, each piece starts where it was on the title page.
  const settle = (el: HTMLElement, from: DOMRect) => {
    const r = el.getBoundingClientRect()
    const k = from.height / r.height
    const dx = (from.left + from.width / 2 - a.page.left) / sx - (r.left + r.width / 2 - s1.left)
    const dy = (from.top - a.page.top) / sy - (r.top - s1.top)
    el.animate(
      [
        {
          transformOrigin: '50% 0',
          transform: `translate(${dx}px, ${dy}px) scale(${k / sx}, ${k / sy})`,
        },
        { transformOrigin: '50% 0', transform: 'none' },
      ],
      timing,
    )
  }
  settle(title, a.title)
  const r = rule.getBoundingClientRect()
  rule.animate(
    [
      {
        transform: `translate(${(a.rule.left + a.rule.width / 2 - a.page.left) / sx - (r.left + r.width / 2 - s1.left)}px, ${(a.rule.top - a.page.top) / sy - (r.top - s1.top)}px) scale(${a.rule.width / sx / r.width}, 1)`,
      },
      { transform: 'none' },
    ],
    timing,
  )
  // What the title page did not have comes in once the sheet is nearly there, the text too (it
  // may come in while the sheet moves).
  arriving.value = true
  window.setTimeout(() => (arriving.value = false), 1200)
  const rest: Element[] = [
    ...(titlePage.value?.querySelectorAll('.series, .subtitle, .byline, .adds') ?? []),
    ...document.querySelectorAll(
      '.write .outline-ticks, section.sheet .sheet-header, .shell .rail, .shell .desk-tabs',
    ),
  ]
  for (const el of rest)
    el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
      duration: 900,
      easing: 'ease-out',
    })
}
onMounted(() => void nextTick(arrive))

/** The section that holds a scene, by the scene's id. */
/**
 * Shiro changed one scene: its text goes in place, the rest of the view and the scroll stay where
 * the writer is. False when the scene is not in the view (or is live), for a whole reload.
 */
async function reloadScene(scene: string): Promise<boolean> {
  const v = workspace.vault
  const s = sources.value?.find((x) => session.idOf(x.id) === scene)
  const ed = editor.value
  if (!v || !s || !ed?.editor || ed.liveBody(s.id) != null) return false
  // The file once it holds what the writer typed in the scene and had not saved: shown the file
  // as it was, the section lost those words until the next reload (the session's `settled`).
  const body = await session.settled(s.id)
  // Not told (the writer's text cannot be saved now), or the view was made again meanwhile: the
  // section keeps what it holds, and the next save merges the file's text in.
  if (body === null || editor.value !== ed || !sources.value?.includes(s)) return true
  session.rebase(s.id, body)
  s.markdown = body
  ed.setSceneText(s.id, body, { history: true })
  return true
}
const sectionOf = (scene: string) =>
  sources.value?.find((x) => session.idOf(x.id) === scene)?.id ?? scene

defineExpose({
  /** A scene's moments and headings, for the outline (moments.ts). */
  sceneMarks: (scene: string) => editor.value?.sceneMarks(sectionOf(scene)) ?? [],
  showMark: (scene: string, index: number) =>
    editor.value?.showMark(sectionOf(scene), index) ?? false,
  /** The scene's moment or heading the writer is at (SceneEditor's markOn); -1 before the first. */
  markOn: (scene: string) => editor.value?.markOn(sectionOf(scene)) ?? -1,
  moveMoment: (scene: string, from: number, to: number) =>
    !readOnlyScene(sectionOf(scene)) &&
    (editor.value?.moveMoment(sectionOf(scene), from, to) ?? false),
  /** What the view holds, by name. */
  title: computed(() => members.value?.title ?? ''),
  state: session.state,
  flush: () => session.flush(),
  /** Reloads the text from the files, after Shiro or a command changed them. */
  reload: load,
  reloadScene,
  showScene: (id: string, at?: 'start' | 'end') => editor.value?.showScene(id, at),
  /**
   * Goes to a scene asked for from elsewhere (Go there on a face): the caret at its start, and the
   * writer on it now, not on the title page, even with a short book's title page still in sight.
   */
  goToScene(id: string) {
    letGo()
    editor.value?.showScene(id)
    showingTitle(false)
  },
  showPage,
  /** Scrolls back to the whole book's title page. */
  showTitle,
  /** Splits the scene the caret is in, at the caret. */
  split: () => editor.value?.split(),
  rewrite: (key: string) => editor.value?.rewrite(key),
  find: (replacing = false) => editor.value?.find(replacing),
  findStep: (dir: 1 | -1) => editor.value?.findStep(dir),
  /** A scene about to join the view: the caret goes to it once it is there. */
  /** A scene just made, shown next: its title selected when it is to be named (`title`). */
  expect: (id: string, o: { title?: boolean } = {}) => {
    expected = id
    expectTitle = !!o.title
  },
  editor: computed(() => editor.value?.editor),
  /** The scene the caret is in. */
  current: computed(() => (current.value ? session.idOf(current.value) : null)),
  /** The scenes the view shows. */
  ids,
  cutToStash: () => editor.value?.cutToStash(),
  insertAtCaret: (markdown: string, caretAfter = false) =>
    editor.value?.insertAtCaret(markdown, caretAfter) ?? false,
  selectMarker: (text: string, nth: number, scene: string) =>
    editor.value?.selectMarker(
      text,
      nth,
      sources.value?.find((x) => session.idOf(x.id) === scene)?.id ?? scene,
    ) ?? false,
})
</script>

<template>
  <div
    ref="root"
    class="continuous"
    :class="{ arriving }"
    :style="pageHeight ? { '--scene-min-height': `${pageHeight}px` } : undefined"
    @pointerdown="intoText"
    @keydown="intoText"
    @pointerup="lookSoon"
    @keyup="lookSoon"
  >
    <figure
      v-if="scope === 'book' && cover"
      ref="coverLeaf"
      class="cover-leaf"
      data-leaf="cover"
      data-testid="book-cover-leaf"
    >
      <img v-if="coverUrl" :src="coverUrl" :alt="t('pages.coverLabel')" />
      <button type="button" class="replace shiro-button quiet" @click="toCover">
        {{ t('pages.replaceCover') }}
      </button>
    </figure>
    <header
      v-if="scope === 'book'"
      ref="titlePage"
      class="title-leaf"
      data-testid="book-title-page"
    >
      <span ref="ruleEl" class="rule" aria-hidden="true" />
      <p v-if="book.series" class="series" data-testid="title-page-series">{{ book.series }}</p>
      <h1 ref="titleEl" class="scope-title">
        <InlineValue
          :value="book.title"
          :label="t('publish.details.title')"
          :placeholder="t('write.untitled')"
          :readonly="can !== 'edit'"
          data-testid="title-page-name"
          @save="rename"
        />
      </h1>
      <p v-if="book.subtitle || subtitleOpen" class="subtitle">
        <InlineValue
          ref="subtitleEl"
          :value="book.subtitle"
          :label="t('publish.details.subtitle')"
          :placeholder="t('publish.details.addSubtitle')"
          :readonly="can !== 'edit'"
          data-testid="title-page-subtitle"
          @save="saveSubtitle"
          @done="subtitleDone"
        />
      </p>
      <p v-if="book.author" class="byline">{{ book.author }}</p>
      <div
        v-if="can === 'edit' && !ui.focus && ((!book.subtitle && !subtitleOpen) || !book.author)"
        class="adds"
      >
        <button
          v-if="!book.subtitle && !subtitleOpen"
          type="button"
          class="add tap-tall"
          data-testid="title-page-add-subtitle"
          @click="addSubtitle"
        >
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{
            t('publish.details.subtitle')
          }}
        </button>
        <button
          v-if="!book.author"
          type="button"
          class="add tap-tall"
          data-testid="title-page-add-author"
          @click="toAuthor"
        >
          <Plus :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('continuous.author') }}
        </button>
      </div>
      <StructureChips v-if="wantsStructure" />
    </header>
    <BookLeaves v-if="scope === 'book'" side="front" />
    <div v-else class="head">
      <h1 class="scope-title">{{ members.title || t('write.untitled') }}</h1>
      <p v-if="!ui.focus" class="scope-count">{{ count }}</p>
    </div>
    <p v-if="locked" class="locked" role="status">
      <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('continuous.locked') }}</span>
    </p>
    <p v-else-if="can !== 'edit'" class="locked" role="status" data-testid="role-note">
      <Eye :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t(`roles.note.${can}`) }}</span>
    </p>
    <p v-else-if="someReadOnly" class="locked" role="status" data-testid="some-read-only">
      <Lock :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ t('continuous.someReadOnly') }}</span>
    </p>
    <p v-if="sources && !sources.length" class="empty">{{ t('continuous.empty') }}</p>
    <SceneEditor
      v-else-if="sources"
      :key="editorKey"
      :compare-with="compareWith"
      ref="editor"
      markdown=""
      :scenes="sources"
      :comment-docs="ids"
      :highlight-key="workspace.vault?.project.highlights"
      :lang="lang"
      :placeholder="t('write.startWriting')"
      :label="t('continuous.textLabel', { title: members.title, count })"
      :spell="spell"
      :grammar="ui.editor.grammar && grammarStore.enabled"
      :typography="ui.editor.typography"
      :dashes="ui.editor.dashes"
      :indented="ui.editor.paragraphs === 'indented'"
      :typewriter="(ui.focus || ui.editor.focusAnywhere) && ui.editor.typewriter"
      :dim="(ui.focus || ui.editor.focusAnywhere) && ui.editor.dim"
      :dim-sentence="ui.editor.dimBy === 'sentence'"
      :typewriter-at="{ top: 0.25, middle: 0.5, bottom: 0.7 }[ui.editor.typewriterAt]"
      :system-spellcheck="ui.editor.systemSpellcheck"
      :ruler="ui.editor.ruler"
      :references="references"
      :locked="locked"
      :can="can"
      :no-shiro="ai.disabled || currentHidden"
      :shared="shared"
      :research="research"
      :authorship="ui.authorship.record"
      :provenance="ui.markingAuthorship"
      :provenance-focus="ui.authorship.focus"
      :read-only-scene="readOnlyScene"
      :may-rename-folder="(id: string) => !locked && sceneMenu.mayRename(id)"
      :live="live.on.value ? live.textFor : null"
      :who-wrote="live.on.value && ui.authorship.whoWrote !== 'off' ? ui.authorship.whoWrote : null"
      @live="onLive"
      @say="(text: string) => emit('say', text)"
      @ready="onReady"
      @view="onView"
      @scene-change="onSceneChange"
      @current-scene="onCurrent"
      @marks="emit('marks')"
      @place="onPlace"
      @blocked="onBlocked"
      @alternative-back="(id: string) => alts.open(session.idOf(id), null)"
      @read-only="onReadOnly"
      @load-failed="onLoadFailed"
      @detached="
        (list: string[]) =>
          comments.setDetached(
            list,
            anchors.map((a) => a.id),
          )
      "
      @comment="onComment"
      @listen="emit('listen')"
      @open-comment="onOpenComment"
      @shiro="onShiro"
      @proposal="() => (ui.shiroOpen = true)"
      @add-word="(w: string) => workspace.addToDictionary(w)"
      @command="onCommand"
      @stash="
        (md: string, scene: string | null) => emit('stash', md, scene ? session.idOf(scene) : null)
      "
    />
    <BookLeaves v-if="scope === 'book'" side="back" />
  </div>
</template>

<style scoped>
.head {
  margin: 0 0 30px;
}
.arriving > :not(.title-leaf) {
  animation: arrive-in 0.5s ease-out 0.45s both;
}
@keyframes arrive-in {
  from {
    opacity: 0;
  }
}
/* The title page: the first page of the book, as tall as most of the sheet, its title centred. */
/* The cover: a leaf of its own before the title page, the image whole, Replace on hover. */
.cover-leaf {
  position: relative;
  display: grid;
  place-items: center;
  min-height: var(--scene-min-height, min(56 * var(--vh), 520px));
  margin: 0;
  padding: var(--space-6) 0;
  scroll-margin-top: var(--space-6);
}
.cover-leaf img {
  max-width: min(360px, 70%);
  max-height: min(70 * var(--vh), 560px);
  border-radius: 2px;
  box-shadow: var(--shadow-2, 0 6px 24px rgb(0 0 0 / 0.18));
}
.cover-leaf .replace {
  position: absolute;
  top: var(--space-4);
  right: 0;
  opacity: 0;
  transition: opacity var(--dur-fast) var(--ease);
}
.cover-leaf:hover .replace,
.cover-leaf .replace:focus-visible {
  opacity: 1;
}
.title-leaf {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  min-height: var(--scene-min-height, min(56 * var(--vh), 520px));
  margin: 0;
  padding: var(--space-6) 0;
  text-align: center;
  scroll-margin-top: var(--space-6);
}
.title-leaf .rule {
  width: min(420px, 70%);
  height: 5px;
  margin-bottom: var(--space-2);
  border-top: 1px solid var(--line-strong);
  border-bottom: 1px solid var(--line-strong);
}
.title-leaf .scope-title {
  width: min(560px, 100%);
  font: 500 clamp(30px, 5 * var(--vw), 44px) / 1.15 var(--font-serif);
  letter-spacing: -0.015em;
}
.title-leaf .scope-title :deep(.inline-value) {
  position: relative;
  display: flex;
  align-items: center;
}
/* Below the field, without moving the page while the title is typed. */
.title-leaf .scope-title :deep(.iv-keys) {
  position: absolute;
  top: 100%;
  inset-inline: 0;
  text-align: center;
}
.title-leaf .scope-title :deep(.iv-rest),
.title-leaf .scope-title :deep(.iv-field) {
  text-align: center;
}
.title-leaf .scope-title :deep(.iv-rest.empty) {
  color: var(--ink);
}
/*
 * Written in the type itself: no box and no ring. A short rule under the words, centred as the
 * title page is, says where the keys go: faint on hover and with the keyboard's focus, in ink
 * while it is being written. A selection is tinted as in the text.
 */
.title-leaf :deep(.iv-rest),
.title-leaf :deep(.iv-field),
.title-leaf :deep(.iv-rest:hover:not(:disabled)) {
  --hairline: transparent;
  border-color: transparent;
  border-radius: 0;
  background: linear-gradient(var(--hairline), var(--hairline)) center bottom / min(160px, 100%) 1px
    no-repeat;
  outline: none;
}
.title-leaf :deep(.iv-rest:hover:not(:disabled)),
.title-leaf :deep(.iv-rest:focus-visible) {
  --hairline: var(--line-strong);
}
.title-leaf :deep(.iv-field) {
  --hairline: var(--ink-faint);
  caret-color: var(--ink);
}
.title-leaf :deep(.iv-field::placeholder) {
  color: var(--ink-faint);
}
.title-leaf :deep(.iv-field::selection) {
  background: color-mix(in srgb, var(--ai) 18%, transparent);
}
@media (forced-colors: active) {
  .title-leaf :deep(.iv-field),
  .title-leaf :deep(.iv-rest:focus-visible) {
    outline: 2px solid Highlight;
  }
}
.title-leaf .series {
  margin: 0;
  font: var(--type-section-title);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.title-leaf .subtitle {
  width: min(520px, 100%);
  margin: calc(-1 * var(--space-2)) 0 0;
  font: italic 400 clamp(18px, 2.6 * var(--vw), 22px) / 1.35 var(--font-serif);
  color: var(--ink-muted);
}
.title-leaf .subtitle :deep(.inline-value) {
  display: flex;
  align-items: center;
  width: 100%;
}
.title-leaf .subtitle :deep(.iv-rest),
.title-leaf .subtitle :deep(.iv-field) {
  margin: 0;
  font: inherit;
  text-align: center;
}
.title-leaf .subtitle :deep(.iv-field) {
  width: 100%;
}
/* The name alone, in small capitals, as a printed title page sets it. */
.title-leaf .byline {
  margin: var(--space-3) 0 0;
  font: 400 20px / 1.4 var(--font-serif);
  font-variant: small-caps;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
}
/* What the page still lacks, quiet until the page is pointed at. */
.title-leaf .adds {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
  margin-top: var(--space-2);
  opacity: 0.55;
  transition: opacity 0.15s;
}
.title-leaf:hover .adds,
.title-leaf .adds:focus-within {
  opacity: 1;
}
@media (hover: none) {
  .title-leaf .adds {
    opacity: 1;
  }
}
.title-leaf .add {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px 0 8px;
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-pill);
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  white-space: nowrap;
}
.title-leaf .add:hover {
  border-style: solid;
  background: var(--hover);
  color: var(--ink);
}
@media (forced-colors: active) {
  .title-leaf .add {
    border-color: ButtonText;
  }
}
.scope-title {
  margin: 0;
  font: var(--type-scene-title);
  letter-spacing: -0.01em;
  color: var(--ink);
}
.scope-count {
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.locked {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.empty {
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
@media (max-width: 699px) {
  .scope-title {
    font-size: 32px;
    line-height: 38px;
  }
}
</style>
