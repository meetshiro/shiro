<script lang="ts">
import type { Landed } from '../../stores/shiro'
/**
 * An outside agent's changes already washed in an editor: washed once, when a scene with its words
 * is first open after it landed, then hoverable. A scene opened again (or the app reloaded) marks
 * them again, hoverable with no wash.
 */
const marked = new WeakSet<Landed>()
</script>

<script setup lang="ts">
/**
 * Shiro writing in the text from the chat: the edit on its way streams in place behind Shiro's
 * caret (its name and typing dots); once it lands, the new words stay highlighted until the
 * writer's next keystroke or for ten seconds (an outside agent's for a few seconds, whether they
 * were on screen or not), and hovering them shows what they read before, with Undo. The page follows the words unless the writer typed in the last moments, when a small pill
 * points to them instead. One edit or many, nothing else floats over the page: the chat's cards
 * keep the record.
 */
import type { Editor } from '@tiptap/core'
import {
  clearShiroWrites,
  sceneRange,
  settleShiroChanges,
  setShiroWriting,
  shiroChanges,
  shiroLanded,
  getSpot,
  peerRuns,
  settlePeerRuns,
  spotKey,
  undoPeerRun,
  undoShiroChange,
  type ShiroChange,
  type WritingNow,
} from '@shiro/editor'
import type { LiveEdit } from '@shiro/ai'
import { ArrowDown, ArrowUp, ArrowUpRight, MessageSquare, Undo2 } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNextScenesStore } from '../../stores/nextScenes'
import { initialsOf, usePresenceStore } from '../../stores/presence'
import { AGENT_LANDED_MS, useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { pageRect, pageWindow } from '../../uiZoom'
import AgentFace from './AgentFace.vue'
import { agentBrand } from './agentBrand'

const props = defineProps<{
  editor: Editor
  /** The open scene; in the continuous view, null (its scenes are sections of the text). */
  scene: string | null
  continuous: boolean
  off: boolean
}>()
const emit = defineEmits<{ say: [text: string] }>()

const { t, locale } = useI18n()
const shiro = useShiroStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()

/** The writer typed in the last few seconds: Shiro's words do not pull the page away then. */
const TYPING_MS = 4000
let typedAt = 0
const view = () => (props.editor.isDestroyed ? null : props.editor.view)

function here(scene: string): boolean {
  const v = view()
  if (!v) return false
  return props.continuous ? !!sceneRange(v.state, scene) : scene === props.scene
}
const titleOf = (scene: string) => workspace.vault?.node(scene)?.title ?? ''

/** What the editor draws of an edit on its way: what Shiro does while its caret waits, in words. */
const DOING = {
  reading: 'start.draftPage.reading',
  planning: 'start.draftPage.planningBook',
  brief: 'start.draftPage.briefing',
  chapter: 'start.draftPage.checking',
  comments: 'start.draftPage.comments',
} as const
function drawn(w: LiveEdit): WritingNow {
  const { waiting, ...rest } = w
  if (!waiting) return rest
  const doing = waiting.doing ? t(DOING[waiting.doing]) : ''
  return { ...rest, waiting: [doing, ...waiting.brief].filter(Boolean) }
}

/**
 * The page that scrolls under an editor, found once: asked on every tick and every frame while
 * Shiro writes, the walk up through `getComputedStyle` took a twelfth of the main thread.
 */
const scrollers = new WeakMap<HTMLElement, HTMLElement>()
function scroller(el: HTMLElement): HTMLElement | null {
  const had = scrollers.get(el)
  if (had?.isConnected && had.contains(el)) return had
  for (let p = el.parentElement; p; p = p.parentElement)
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) {
      scrollers.set(el, p)
      return p
    }
  return null
}
/** What shows of the sheet, on screen. */
function sheetBox() {
  const v = view()
  if (!v) return null
  const dom = v.dom as HTMLElement
  const sc = scroller(dom)
  const box = pageRect(sc ?? dom)
  const text = pageRect(dom)
  const win = pageWindow()
  return {
    top: Math.max(0, box.top),
    bottom: Math.min(win.height, box.bottom),
    x: Math.min(Math.max(text.left + text.width / 2, 16), win.width - 16),
    sc,
  }
}

// ---------------------------------------------------------------- the edit on its way

/** Where the words are, when not on screen: the pill that points to them. */
const pointer = ref<{ dir: 'up' | 'down' | 'away'; scene: string } | null>(null)
/** The scene the page went to for this edit, so it goes once. */
let wentTo: string | null = null
let following = 0

/** The words on their way: kept from tick to tick and frame to frame while it is the page's. */
let live: HTMLElement | null = null
function liveEl(): HTMLElement | null {
  const dom = view()?.dom as HTMLElement | undefined
  if (live?.isConnected && dom?.contains(live)) return live
  live = dom?.querySelector<HTMLElement>('.sw-live') ?? null
  return live
}
/** The writer asked for less motion: the page jumps to the words, never glides. */
const still = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The writer scrolled the page themselves while Shiro writes (With AI's first draft, pick 3A): the
 * page stops following, the pill points to the words, until the writer goes back to them.
 */
let away = false
/** When the writer last moved the page. */
let awayAt = 0
function onPageScroll(e: Event) {
  if (!shiro.writing || shiro.writing.by || props.off) return
  const el = e.target as HTMLElement | null
  const dom = view()?.dom as HTMLElement | undefined
  const sc = dom ? scroller(dom) : null
  if (!sc || !(el instanceof Node) || !sc.contains(el)) return
  away = true
  awayAt = Date.now()
}
/** The keys that scroll a page: the writer moving it themselves, as the wheel does. */
const SCROLL_KEYS = new Set(['PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown', ' '])
function onPageKey(e: KeyboardEvent) {
  if (SCROLL_KEYS.has(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) onPageScroll(e)
}
/**
 * A pointer held down in the page: the page scrolling meanwhile is the writer's (the scrollbar
 * dragged, a middle-click scroll, a selection running past the edge). Only the wheel, a touch and
 * the keys counted, and the page was pulled back to the words each frame under the writer's hand.
 */
let pressed = false
function onPointer(e: PointerEvent) {
  pressed = e.type === 'pointerdown'
}
function onScrolled(e: Event) {
  if (pressed) onPageScroll(e)
}
window.addEventListener('wheel', onPageScroll, { passive: true, capture: true })
window.addEventListener('touchmove', onPageScroll, { passive: true, capture: true })
window.addEventListener('keydown', onPageKey, { capture: true })
window.addEventListener('pointerdown', onPointer, { passive: true, capture: true })
window.addEventListener('pointerup', onPointer, { passive: true, capture: true })
window.addEventListener('pointercancel', onPointer, { passive: true, capture: true })
window.addEventListener('scroll', onScrolled, { passive: true, capture: true })
onBeforeUnmount(() => {
  window.removeEventListener('wheel', onPageScroll, { capture: true })
  window.removeEventListener('touchmove', onPageScroll, { capture: true })
  window.removeEventListener('keydown', onPageKey, { capture: true })
  window.removeEventListener('pointerdown', onPointer, { capture: true })
  window.removeEventListener('pointerup', onPointer, { capture: true })
  window.removeEventListener('pointercancel', onPointer, { capture: true })
  window.removeEventListener('scroll', onScrolled, { capture: true })
})

/** How far down the sheet the words are kept as they are written: the line the writer reads on. */
const READING_LINE = 0.6
/** Words this close to the sheet's top or bottom edge are off the page, for the pill. */
const EDGE = 48

/** The writer holds the page: they typed a moment ago, scrolled it themselves, or said Stay here. */
const held = () => Date.now() - typedAt < TYPING_MS || stayed() || away

/** Follows the words, or points to them while the writer types (4C). */
function follow(scene: string) {
  let typing = held()
  if (!here(scene)) {
    // Another scene: open it, unless the writer is typing here.
    if (!typing && !props.continuous && wentTo !== scene) {
      wentTo = scene
      pointer.value = null
      shiro.goToScene(scene)
      return
    }
    pointer.value = { dir: 'away', scene }
    return
  }
  const el = liveEl()
  const box = sheetBox()
  if (!el || !box) return
  const r = pageRect(el)
  // Not measured: the Mac app (WebKit) gives an empty box at the top of the window for words in
  // a scene the page skips while it is far from the screen. The browser itself knows the way.
  if (!r.width && !r.height) {
    if (typing) pointer.value = { dir: 'away', scene }
    else if (Date.now() - following >= 500) {
      following = Date.now()
      pointer.value = null
      el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' })
    }
    return
  }
  // Lines down the page: the text's own strip follows, from side to side.
  const strip = el.closest<HTMLElement>('.vertical')
  if (strip) {
    const s = pageRect(strip)
    const dir = r.right > s.right ? 'up' : r.left < s.left + EDGE ? 'down' : null
    pointer.value = typing && dir ? { dir, scene } : null
    if (!typing && dir) strip.scrollLeft -= s.left + s.width * (1 - READING_LINE) - r.left
    return
  }
  const line = box.top + (box.bottom - box.top) * READING_LINE
  const above = r.bottom < box.top + EDGE
  const below = r.bottom > box.bottom - EDGE
  // The writer brought the words back to the reading line and let go: the page follows again.
  if (away && Math.abs(r.bottom - line) <= EDGE && Date.now() - awayAt > 600) {
    away = false
    typing = held()
  }
  if (typing) {
    pointer.value = above || below ? { dir: above ? 'up' : 'down', scene } : null
    return
  }
  pointer.value = null
  if (box.sc) {
    // On the page from the first word: kept on the reading line once they pass it.
    if (above || r.bottom > line + 1) glide()
    return
  }
  if (!above && !below) return
  if (Date.now() - following < 500) return
  following = Date.now()
  el.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' })
}

/**
 * The page kept under the words: once they pass the reading line, it moves by what the text grew,
 * a little each frame, the words measured again each time. It starts softly and never runs: its
 * speed builds up frame by frame and falls off as the words near the line. Before, the page stood
 * still until the words reached its bottom edge, then came back in one lurch of a third of the
 * sheet, every few seconds (and one smooth scroll by the distance seen at its start ran past the
 * words: the scenes it passed were laid out on the way and changed height under it).
 */
let gliding = 0
/** Pixels a frame, now. */
let speed = 0
/** The part of a pixel not scrolled yet: a page only scrolls by whole ones. */
let owed = 0
/** How much the speed may grow a frame, and its limit. */
const GLIDE_GAIN = 1.5
const GLIDE_MAX = 40
/**
 * The same, while the words are more than a sheet away (an edit in a scene far down a long book):
 * the page travels there, then follows at the pace above. At that pace alone it never arrived.
 */
const TRAVEL_GAIN = 12
const TRAVEL_MAX = 400
function glide() {
  if (gliding) return
  const rest = () => {
    speed = 0
    owed = 0
  }
  const step = () => {
    gliding = 0
    const el = liveEl()
    const box = sheetBox()
    if (!el || !box?.sc || held() || props.off) return rest()
    const r = pageRect(el)
    if (!r.width && !r.height) return rest()
    let d = r.bottom - (box.top + (box.bottom - box.top) * READING_LINE)
    // Words above the line stay where they are, unless they left the sheet by its top.
    if (d < 0 && r.bottom >= box.top + EDGE) d = 0
    if (Math.abs(d) < 1) return rest()
    // Less motion asked for: the page is where the words are at once.
    if (still()) {
      box.sc.scrollTop += d
      return rest()
    }
    const far = Math.abs(d) > box.bottom - box.top
    speed = Math.min(
      Math.abs(d) * 0.14,
      speed + (far ? TRAVEL_GAIN : GLIDE_GAIN),
      far ? TRAVEL_MAX : Math.max(GLIDE_MAX, speed - TRAVEL_GAIN),
    )
    owed += Math.max(speed, 0.25)
    const whole = Math.min(Math.trunc(owed), Math.ceil(Math.abs(d)))
    if (whole >= 1) {
      owed -= whole
      const was = box.sc.scrollTop
      box.sc.scrollTop = was + Math.sign(d) * whole
      // The end of the page: nothing more to follow.
      if (Math.abs(box.sc.scrollTop - was) < 0.5) return rest()
    }
    gliding = requestAnimationFrame(step)
  }
  gliding = requestAnimationFrame(step)
}
onBeforeUnmount(() => cancelAnimationFrame(gliding))

function goToWords() {
  const p = pointer.value
  if (!p) return
  typedAt = 0
  away = false
  stayFor.value = null
  if (p.dir === 'away') {
    wentTo = p.scene
    shiro.goToScene(p.scene)
    pointer.value = null
    return
  }
  liveEl()?.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' })
  pointer.value = null
}

/** The edit on its way, when it is the text's: a take being made is not (`making`). */
const inText = () => (shiro.writing?.take ? null : shiro.writing)

watch(
  () => inText(),
  async (w, was) => {
    // The agent's gone quiet a minute: staying ends, the next one is followed again.
    clearTimeout(stayEnds)
    if (!w && stayFor.value) stayEnds = setTimeout(() => (stayFor.value = null), 60_000)
    // A new edit from the chat: the page follows it, whatever the writer did with the last one.
    if (w && !was && !w.quiet) away = false
    const v = view()
    if (!v || props.off) return
    if (!w) {
      setShiroWriting(v, null)
      pointer.value = null
      wentTo = null
      return
    }
    if (here(w.scene)) {
      // Words lit by Show me give way to the edit being written, so its struck words read struck.
      if (getSpot(v.state)) v.dispatch(v.state.tr.setMeta(spotKey, null))
      setShiroWriting(v, drawn(w))
    } else setShiroWriting(v, null)
    await nextTick()
    follow(w.scene)
  },
)

// The first draft goes on (Resume, Continue writing): the page follows its words again. The
// writer who scrolled up before pausing had the pill to press first.
const nextScenes = useNextScenesStore()
watch(
  () => nextScenes.book.job?.state,
  (s) => {
    if (s === 'running') away = false
  },
)

// ---------------------------------------------------------------- following an agent

/**
 * An outside agent writing: the page follows it from scene to scene (as Follow does a co-author)
 * while the writer is not typing or scrolling, and says so, with Stay here. Staying holds until
 * that agent leaves the book or the writer goes to its words.
 */
const stayFor = ref<string | null>(null)
let stayEnds: ReturnType<typeof setTimeout> | undefined
const stayed = () => !!shiro.writing?.by && stayFor.value === shiro.writing.by
const followingAgent = computed(() => {
  const w = inText()
  if (!w?.by || stayFor.value === w.by || pointer.value || props.off) return null
  return w.by
})

/**
 * A take of a scene being made by an agent (or Shiro): not in the book, so not written in the
 * text. Said where the page's pill goes, with its words counting up as they are written, until it
 * is made (the takes beside the scene then show it).
 */
const making = computed(() => {
  const w = shiro.writing
  if (!w?.take || props.off) return null
  return {
    name: w.by || t('shiroWrites.name'),
    scene: titleOf(w.scene) || t('write.untitled'),
    words: (w.text.match(/[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? []).length,
    tone: w.by ? agentBrand(w.by).tone : undefined,
  }
})
function stayHere() {
  stayFor.value = shiro.writing?.by ?? null
}
function onScroll() {
  if (shiro.writing?.by) typedAt = Date.now()
}

// ---------------------------------------------------------------- what landed

/** The changes asked to be marked in the editor as it is now: once each, until it clears. */
let markedHere = new WeakSet<Landed>()
function mark(list: readonly Landed[]) {
  const v = view()
  if (!v || props.off) return
  const mine = list.filter((l) => here(l.scene) && !markedHere.has(l))
  if (!mine.length) return
  for (const l of mine) markedHere.add(l)
  shiroLanded(
    v,
    mine.map((l) => {
      // An agent's change washed before (here, or before the app reloaded): hoverable at once.
      const read = !!l.by && (marked.has(l) || !!l.seen)
      if (l.by) marked.add(l)
      return {
        scene: l.scene,
        old: l.old,
        new: l.new,
        ...(l.by ? { by: l.by } : {}),
        ...(l.group ? { group: l.group } : {}),
        ...(read ? { read: true } : {}),
      }
    }),
  )
}
watch(
  () => shiro.landed,
  (list, old) => mark(list.filter((l) => !old?.includes(l))),
)

// Another scene in the editor: its own marks only, with what Shiro just changed in it, and what
// agents changed in it in the last half hour (`AGENT_LANDED_MS`), marked again where the writer
// left them, hoverable with Undo.
watch(
  () => [props.scene, props.editor] as const,
  async () => {
    const v = view()
    if (!v) return
    clearShiroWrites(v)
    markedHere = new WeakSet()
    await nextTick()
    const t = Date.now()
    const recent = shiro.landed.filter((l) =>
      l.by ? t - l.at < AGENT_LANDED_MS : t - l.at < 10_000,
    )
    mark(recent)
    const w = inText()
    if (w) {
      if (here(w.scene)) setShiroWriting(v, drawn(w))
      await nextTick()
      follow(w.scene)
    }
  },
  { immediate: true },
)

// ---------------------------------------------------------------- the margin card

/** A co-author's change: who wrote it, from the members list. */
interface Person {
  name: string
  colour: string
  photo?: string
}
const card = shallowRef<{
  change: ShiroChange
  /** A co-author's words (`PeerRun`), not an edit of Shiro's or an agent's. */
  person?: Person
  x: number
  y: number
} | null>(null)
const presence = usePresenceStore()
let hideTimer: ReturnType<typeof setTimeout> | null = null
const cantUndo = ref(false)

function changeUnder(e: PointerEvent): { change: ShiroChange; person?: Person } | null {
  const v = view()
  const el = e.target as HTMLElement | null
  if (!v || !el) return null
  const run = el.closest<HTMLElement>('.peer-run')?.dataset.run
  const r = run ? peerRuns(v.state).find((x) => x.id === run) : null
  const who = r ? presence.person(r.who) : null
  if (r && who) {
    const words = v.state.doc.textBetween(r.from, r.to, ' ')
    const change: ShiroChange = {
      ...{ id: r.id, old: '', new: words, by: who.name, seen: words, fresh: false, at: r.at },
      range: { from: r.from, to: r.to },
    }
    return { change, person: { name: who.name, colour: who.colour, photo: who.photo } }
  }
  const list = shiroChanges(v.state)
  if (!list.length) return null
  const text = el.closest<HTMLElement>('.sw-text')
  const change = text?.dataset.change ? list.find((c) => c.id === text.dataset.change) : null
  return change ? { change } : null
}

/** The card waits this long after a key: the writer typing in the page is not asking for it. */
const QUIET_AFTER_KEY_MS = 1200
function onMove(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  // A selection being dragged, or the writer typing: no card comes over the words they work on.
  if (e.buttons || Date.now() - typedAt < QUIET_AFTER_KEY_MS) {
    if (!card.value) return
    if (e.buttons) return hideCard()
  }
  const under = changeUnder(e)
  const c = under?.change
  if (!c) {
    if (card.value && !hideTimer) hideTimer = setTimeout(hideCard, 220)
    return
  }
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = null
  if (card.value?.change.id === c.id) return
  const v = view()!
  const end = pageRect(v.coordsAtPos(c.range.to))
  const start = pageRect(v.coordsAtPos(c.range.from))
  const left = pageRect(v.dom).left
  const win = pageWindow()
  cantUndo.value = false
  card.value = {
    change: c,
    ...(under.person ? { person: under.person } : {}),
    x: Math.min(Math.max(16, left), win.width - 336),
    y: Math.min(end.bottom + 8, win.height - 160) || start.bottom + 8,
  }
}
const cardTitle = computed(() => {
  const c = card.value?.change
  if (!c) return ''
  const key = c.old ? 'changed' : 'added'
  return c.by ? t(`shiroWrites.${key}By`, { name: c.by }) : t(`shiroWrites.${key}`)
})
function hideCard() {
  hideTimer = null
  card.value = null
}
function keepCard() {
  if (hideTimer) clearTimeout(hideTimer)
  hideTimer = null
}

function undoOne() {
  const v = view()
  const c = card.value?.change
  if (!v || !c) return
  if (!(card.value?.person ? undoPeerRun(v, c.id) : undoShiroChange(v, c.id))) {
    cantUndo.value = true
    return
  }
  card.value = null
  emit('say', c.by ? t('shiroWrites.undoneBy', { name: c.by }) : t('shiroWrites.undone'))
}
function showInChat() {
  ui.shiroOpen = true
  card.value = null
}

// ---------------------------------------------------------------- keys and where things float

function onKey(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.key.length > 1) {
    if (e.key !== 'Backspace' && e.key !== 'Delete' && e.key !== 'Enter') return
  }
  typedAt = Date.now()
  // Typing again: the page is the writer's, and Shiro's highlights step aside. An agent's stay
  // hoverable, but for the one the writer types into (the editor drops it).
  const v = view()
  if (v && shiroChanges(v.state).length) {
    settleShiroChanges(v)
    hideCard()
  }
  // A co-author's words are the book's again once the writer types, like Shiro's.
  // After the key has done its work: a redraw now would put the caret back where the editor last
  // read it, before an arrow key the browser has just moved it with.
  if (v && peerRuns(v.state).length)
    setTimeout(() => {
      if (!v.isDestroyed) settlePeerRuns(v)
      hideCard()
    })
}

const tick = ref(0)
const onResize = () => tick.value++
window.addEventListener('resize', onResize)

const floatBox = computed(() => {
  void tick.value
  void pointer.value
  const b = sheetBox()
  if (!b) return null
  return { x: b.x, bottom: Math.max(16, pageWindow().height - b.bottom + 24) }
})

let bound: HTMLElement | null = null
watch(
  () => props.editor,
  (ed) => {
    bound?.removeEventListener('keydown', onKey, true)
    bound?.removeEventListener('pointermove', onMove)
    bound?.removeEventListener('pointerleave', onLeave)
    bound?.removeEventListener('wheel', onScroll)
    bound?.removeEventListener('touchmove', onScroll)
    bound = ed.isDestroyed ? null : (ed.view.dom as HTMLElement).parentElement
    bound?.addEventListener('keydown', onKey, true)
    bound?.addEventListener('pointermove', onMove)
    bound?.addEventListener('pointerleave', onLeave)
    bound?.addEventListener('wheel', onScroll, { passive: true })
    bound?.addEventListener('touchmove', onScroll, { passive: true })
  },
  { immediate: true },
)
function onLeave() {
  if (card.value && !hideTimer) hideTimer = setTimeout(hideCard, 220)
}
onBeforeUnmount(() => {
  bound?.removeEventListener('keydown', onKey, true)
  bound?.removeEventListener('pointermove', onMove)
  bound?.removeEventListener('pointerleave', onLeave)
  bound?.removeEventListener('wheel', onScroll)
  bound?.removeEventListener('touchmove', onScroll)
  window.removeEventListener('resize', onResize)
  if (hideTimer) clearTimeout(hideTimer)
  clearTimeout(stayEnds)
})

const pointerText = computed(() => {
  const p = pointer.value
  if (!p) return ''
  if (p.dir === 'away') return t('shiroWrites.inScene', { title: titleOf(p.scene) })
  return t(p.dir === 'up' ? 'shiroWrites.above' : 'shiroWrites.below')
})
</script>

<template>
  <Teleport v-if="pointer && floatBox && !off" to="body">
    <button
      type="button"
      class="sw-pointer"
      data-testid="shiro-writes-pointer"
      :style="{ left: `${floatBox.x}px`, bottom: `${floatBox.bottom}px` }"
      @mousedown.prevent
      @click="goToWords"
    >
      <span class="dot" aria-hidden="true" />
      {{ pointerText }}
      <ArrowDown v-if="pointer.dir === 'down'" :size="14" aria-hidden="true" />
      <ArrowUp v-else-if="pointer.dir === 'up'" :size="14" aria-hidden="true" />
      <ArrowUpRight v-else :size="14" aria-hidden="true" />
    </button>
  </Teleport>

  <Teleport v-if="followingAgent && floatBox" to="body">
    <div
      class="sw-pointer sw-following"
      role="status"
      data-testid="shiro-writes-following"
      :data-agent="agentBrand(followingAgent).tone"
      :style="{ left: `${floatBox.x}px`, bottom: `${floatBox.bottom}px` }"
      @mousedown.prevent
    >
      <span class="dot" aria-hidden="true" />
      {{ t('shiroWrites.following', { name: followingAgent }) }}
      <button type="button" data-testid="shiro-writes-stay" @click="stayHere">
        {{ t('shiroWrites.stayHere') }}
      </button>
    </div>
  </Teleport>

  <Teleport v-if="making && floatBox" to="body">
    <div
      class="sw-pointer sw-following sw-making"
      role="status"
      data-testid="shiro-writes-take"
      :data-agent="making.tone"
      :style="{ left: `${floatBox.x}px`, bottom: `${floatBox.bottom}px` }"
      @mousedown.prevent
    >
      <span class="dot" aria-hidden="true" />
      {{ t('shiroWrites.makingTake', { name: making.name, scene: making.scene }) }}
      <span class="count" data-testid="shiro-writes-take-words">{{
        t('shiroWrites.takeWords', { n: making.words.toLocaleString(locale) }, making.words)
      }}</span>
    </div>
  </Teleport>

  <Teleport v-if="card" to="body">
    <div
      class="sw-card"
      role="dialog"
      data-testid="shiro-change-card"
      :aria-label="cardTitle"
      :data-agent="card.change.by && !card.person ? agentBrand(card.change.by).tone : undefined"
      :style="{ left: `${card.x}px`, top: `${card.y}px` }"
      @pointerenter="keepCard"
      @pointerleave="onLeave"
      @mousedown.prevent
    >
      <div class="head">
        <span
          v-if="card.person"
          class="person"
          :style="{ '--peer': card.person.colour }"
          data-testid="shiro-change-person"
          aria-hidden="true"
        >
          <img v-if="card.person.photo" :src="card.person.photo" alt="" />
          <template v-else>{{ initialsOf(card.person.name) }}</template>
        </span>
        <AgentFace v-else-if="card.change.by" :name="card.change.by" :size="20" />
        <span v-else class="dot" aria-hidden="true" />
        <span class="k">{{ cardTitle }}</span>
        <span class="acts">
          <!-- An outside agent's change: its own chat is in the agent, not in Ask Shiro. -->
          <button
            v-if="!card.change.by"
            type="button"
            class="shiro-button small quiet"
            @click="showInChat"
          >
            <MessageSquare :size="14" :stroke-width="1.8" aria-hidden="true" />{{
              t('shiroWrites.showInChat')
            }}
          </button>
          <button
            type="button"
            class="shiro-button small quiet"
            :disabled="cantUndo"
            data-testid="shiro-change-undo"
            @click="undoOne"
          >
            <Undo2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiroWrites.undo') }}
          </button>
        </span>
      </div>
      <p v-if="card.change.old" class="old">{{ card.change.old }}</p>
      <p v-if="cantUndo" class="why">
        {{ t(card.change.by ? 'shiroWrites.cannotUndoBy' : 'shiroWrites.cannotUndo') }}
      </p>
    </div>
  </Teleport>
</template>

<style scoped>
.sw-pointer {
  position: fixed;
  z-index: 40;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transform: translateX(-50%);
  font: var(--type-ui-meta);
  font-weight: 500;
  line-height: 26px;
  white-space: nowrap;
  animation: sw-rise 0.25s ease-out both;
}
.sw-pointer {
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--ai);
  color: var(--on-ai);
  box-shadow: var(--shadow-float);
  cursor: pointer;
}
.sw-following {
  padding-right: 4px;
  background: var(--agent);
  color: var(--on-agent);
  cursor: default;
}
.sw-making {
  padding-right: 12px;
}
.sw-making .count {
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}
.sw-following button {
  height: 24px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--on-agent) 18%, transparent);
  color: inherit;
  font: inherit;
  cursor: pointer;
}
.sw-following button:hover {
  background: color-mix(in srgb, var(--on-agent) 28%, transparent);
}
.sw-pointer .dot {
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: currentColor;
  animation: sw-pulse 1.4s ease-in-out infinite;
}
/* The margin card, laid out like the synced field card: a dot and what happened, the old words
   as a quote, the actions as quiet buttons at the right. */
.sw-card {
  position: fixed;
  z-index: 45;
  display: grid;
  gap: 8px;
  width: 320px;
  max-width: calc(100 * var(--vw) - 32px);
  padding: 6px 8px 6px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-card);
  background: var(--paper-raised, var(--sheet));
  color: var(--ink);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
  animation: sw-rise 0.18s ease-out both;
}
.sw-card p {
  margin: 0;
}
.sw-card .head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.sw-card .head .dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--ai);
}
/* A co-author's face, as in the header: their photo, else their initials on their colour. */
.sw-card .person {
  display: inline-grid;
  flex: none;
  place-items: center;
  box-sizing: border-box;
  width: 22px;
  height: 22px;
  overflow: hidden;
  border: 2px solid var(--peer);
  border-radius: 50%;
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-caption);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
}
.sw-card .person img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.sw-card .k {
  flex: 1;
  overflow: hidden;
  font: var(--type-ui-body-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sw-card .old {
  display: -webkit-box;
  overflow: hidden;
  padding: 2px 0 2px 10px;
  border-left: 2px solid var(--line-strong);
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  font: var(--type-synopsis);
  color: var(--ink-muted);
  text-decoration: line-through;
  text-decoration-color: var(--ink-faint);
}
.sw-card .why {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.sw-card .acts {
  display: flex;
  flex: none;
  gap: 2px;
}
.sw-card .old,
.sw-card .why {
  margin-right: 4px;
}
.sw-card .old:last-child,
.sw-card .why:last-child {
  margin-bottom: 6px;
}
@keyframes sw-rise {
  from {
    opacity: 0;
    translate: 0 4px;
  }
}
@keyframes sw-pulse {
  50% {
    transform: scale(0.6);
    opacity: 0.55;
  }
}
@media (prefers-reduced-motion: reduce) {
  .sw-pointer,
  .sw-card,
  .sw-pointer .dot {
    animation: none;
  }
}
</style>
