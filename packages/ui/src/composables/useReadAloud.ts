import {
  readingChunks,
  setReading,
  wordRange,
  type ReadingChunk,
  type ReadingRange,
} from '@shiro/editor'
import { pageAxis } from './pageAxis'
import type { Editor, EditorEvents } from '@tiptap/core'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useBackend } from '../backend/types'
import type { NativeListenEvent, NativePassage } from '../native/types'
import { pickVoice, useSpeaker, voicesFor, type Voice } from '../speech'
import { readingId } from '../speech/native'
import { TOUCH } from '../i18n/touch'
import { sentencesOf } from './useReadText'
import { useShortcutsStore } from '../stores/shortcuts'
import { useUiStore } from '../stores/ui'
import { matches } from './useShortcuts'
import { stillMotion } from '../motion'
import { pageRect } from '../uiZoom'
import { READ_ALOUD_FIX, type SettingsPlace } from './useOpenSettings'

/** What a reading covers: the selection, the scene from the caret or its start, or the chapter. */
export type ReadScope = 'selection' | 'scene' | 'chapter' | 'book'

const BREAK_MS = 700

function scroller(from: HTMLElement): HTMLElement | null {
  for (let n = from.parentElement; n; n = n.parentElement) {
    const y = getComputedStyle(n).overflowY
    if (y === 'auto' || y === 'scroll') return n
  }
  return null
}

/**
 * Read aloud in Write (listen, stop, fix, carry on): reads one sentence at a time with the
 * sentence and word highlighted. Clicking or typing in the text pauses; playing again resumes from
 * the caret, so a fixed sentence is read again. A chapter reading opens each scene in turn.
 */
export function useReadAloud(opts: {
  editor: () => Editor | undefined
  lang: () => string
  scene: () => string | null
  /** The first scene of the open one's chapter, and the scene after the open one. */
  first: () => string | null
  next: () => string | null
  /** The book's first scene, and the scene after the open one in the book. */
  bookFirst?: () => string | null
  bookNext?: () => string | null
  open: (id: string) => void
  /**
   * For a reading that goes on with the screen locked, where no scene can open: the book's title,
   * a scene's title, and the paragraphs of the scenes after this one, as far as the reading goes.
   */
  book?: () => string
  title?: () => string
  after?: (scope: 'chapter' | 'book') => { id: string; title: string; paragraphs: string[] }[]
  /** Tells the writer why reading did not start, and where in Settings it is fixed. */
  say: (text: string, fix?: SettingsPlace) => void
  noVoice: (lang: string) => string
  mac: boolean
}) {
  const ui = useUiStore()
  const shortcuts = useShortcutsStore()
  const speaker = useSpeaker()
  const listen = useBackend().native?.listen ?? null
  const touch = typeof matchMedia === 'function' && matchMedia(TOUCH).matches

  const state = ref<'idle' | 'playing' | 'paused'>('idle')
  const scope = ref<ReadScope>('scene')
  const following = ref(true)
  const voices = shallowRef<Voice[]>([])
  const voice = shallowRef<Voice | null>(null)
  const forLang = computed(() => voicesFor(voices.value, opts.lang()))

  let chunks: ReadingChunk[] = []
  let index = 0
  /** Bumped to cancel the reading under way. */
  let run = 0
  /** Where the reading ends, and where a pause resumes; both follow edits. */
  let end = 0
  let resumeAt = 0
  /** The writer clicked or typed since the pause: resume from the caret. */
  let moved = false
  /** The scene a chapter reading continues in, once its editor is ready. */
  let pending: string | null = null
  /** A reading asked for before the scene's editor was ready (from Cmd+K in another lens). */
  let queued: 'auto' | 'scene' | 'chapter' | 'book' | null = null
  let bound: Editor | null = null
  let box: HTMLElement | null = null

  async function loadVoices() {
    voices.value = await speaker.voices()
    voice.value = pickVoice(voices.value, opts.lang(), ui.speech.voices[opts.lang()])
    return voice.value
  }

  function view() {
    const ed = opts.editor()
    return ed && !ed.isDestroyed ? ed : null
  }

  function mark(m: Parameters<typeof setReading>[1]) {
    const ed = view()
    if (ed) setReading(ed.view, m)
  }

  /** Keeps the words being read in the middle band of the page, unless the writer scrolled away. */
  function follow(pos: number) {
    const ed = view()
    if (!ed || !box || !following.value) return
    const page = pageAxis(ed.view)
    if (page?.vertical) {
      const from = page.startOf(ed.view.coordsAtPos(pos))
      if (from > page.shown * 0.2 && from < page.shown * 0.7) return
      return page.by(from - page.shown * 0.4, stillMotion() ? 'auto' : 'smooth')
    }
    const frame = pageRect(box)
    const y = pageRect(ed.view.coordsAtPos(pos)).top - frame.top
    if (y > frame.height * 0.2 && y < frame.height * 0.7) return
    const still = stillMotion()
    box.scrollTo({
      top: box.scrollTop + y - frame.height * 0.4,
      behavior: still ? 'auto' : 'smooth',
    })
  }

  function build(range: ReadingRange) {
    const ed = view()
    return ed ? readingChunks(ed.state.doc, opts.lang(), { ...range, notes: ui.speech.notes }) : []
  }

  // ------------------------------------------------------------ the shell's reader

  /** The reading the shell has, and what of it is being said. */
  let passages: NativePassage[] = []
  let nativeId = 0
  let said = -1
  /** It goes on past the open scene. */
  let runsOn = false
  /** The scene the shell went on into, until its editor is ready. */
  let crossing: string | null = null
  let word: { at: number; length: number } | null = null
  let frame = 0

  function playNative(i: number) {
    const v = voice.value
    if (!listen || !v) return stop()
    const scene = opts.scene() ?? ''
    const title = opts.title?.() ?? ''
    passages = chunks.slice(i).map((c) => ({ text: c.pause ? '' : c.text, scene, title }))
    const here = passages.length
    if (scope.value === 'chapter' || scope.value === 'book')
      for (const s of opts.after?.(scope.value) ?? [])
        for (const x of sentencesOf(s.paragraphs, opts.lang()))
          passages.push({ text: x.text, scene: s.id, title: s.title })
    runsOn = passages.length > here
    said = -1
    word = null
    index = i
    crossing = null
    nativeId = readingId()
    void listen
      .start({
        id: nativeId,
        book: opts.book?.() ?? '',
        voice: v.id.replace(/^native:/, ''),
        rate: ui.speech.rate,
        passages,
      })
      .catch(() => stop())
  }
  /** The sentence being said, lit in the text: found by its words, from where the reading was. */
  function showSaid() {
    const p = passages[said]
    if (!p) return
    if (runsOn && p.scene !== (opts.scene() ?? '')) {
      if (crossing === p.scene) return
      crossing = p.scene
      mark({ sentence: null, word: null })
      opts.open(p.scene)
      return
    }
    if (crossing) return
    const same = (c: ReadingChunk) => (c.pause ? '' : c.text) === p.text
    let at = chunks.findIndex((c, n) => n >= index && same(c))
    if (at < 0) at = chunks.findIndex(same)
    if (at < 0) return
    index = at
    const c = chunks[at]!
    resumeAt = c.from
    mark({ sentence: c.pause ? null : c, word: null })
    const w = word && ui.speech.words ? wordRange(c, word.at, word.length) : null
    if (w) mark({ word: w })
    follow(w?.from ?? c.from)
  }
  function onNative(e: NativeListenEvent) {
    if (e.id !== nativeId || state.value === 'idle') return
    if (e.kind === 'ended') return nativeEnded()
    // Another voice took the shell's reader (a reply read in the chat): play picks up from here.
    if (e.kind === 'paused' || e.kind === 'stopped') {
      // The page's own pause is said back too: it already knows whether the writer's hand moved.
      if (state.value === 'paused') return
      state.value = 'paused'
      moved = false
      return mark({ word: null })
    }
    if (e.kind === 'playing') {
      state.value = 'playing'
      return
    }
    said = e.index
    word = e.kind === 'word' ? { at: e.at, length: e.length } : null
    // What was said while the screen was off comes all at once: only the last of it is shown.
    frame ||= requestAnimationFrame(() => {
      frame = 0
      if (state.value !== 'idle') showSaid()
    })
  }
  /** All the shell was given is read: a long chapter or book goes on from the next scene. */
  function nativeEnded() {
    const next = passages.at(-1)?.scene === opts.scene() || !runsOn ? nextScene() : null
    if (!next) return stop()
    nativeId = 0
    pending = next
    mark({ sentence: null, word: null })
    opts.open(next)
  }
  /** The scene a chapter or book reading goes on to after the open one. */
  function nextScene() {
    if (scope.value === 'chapter') return opts.next()
    return scope.value === 'book' ? (opts.bookNext?.() ?? null) : null
  }
  const unheard = listen?.on(onNative)

  async function playFrom(i: number) {
    if (listen) {
      run++
      state.value = 'playing'
      moved = false
      return playNative(i)
    }
    const my = ++run
    speaker.stop()
    state.value = 'playing'
    moved = false
    for (index = i; index < chunks.length; index++) {
      if (my !== run) return
      const c = chunks[index]!
      resumeAt = c.from
      mark({ sentence: c.pause ? null : c, word: null })
      follow(c.from)
      if (c.pause) {
        await new Promise((r) => setTimeout(r, BREAK_MS / ui.speech.rate))
        if (my !== run) return
        continue
      }
      if (!voice.value) return stop()
      await speaker.speak(c.text, {
        voice: voice.value,
        rate: ui.speech.rate,
        onWord(at, length) {
          if (my !== run || !ui.speech.words) return
          const w = wordRange(c, at, length)
          if (!w) return
          mark({ word: w })
          follow(w.from)
        },
      })
      // Paused or skipped: `index` stays on the sentence that was being read.
      if (my !== run) return
    }
    if (my !== run) return
    const next = nextScene()
    if (!next) return stop()
    // The next scene opens; its editor calls ready() and the reading carries on there.
    pending = next
    mark({ sentence: null, word: null })
    opts.open(next)
  }

  /** Starts reading: the selection, else from the caret to the end of the scene (or chapter). */
  async function read(kind: 'auto' | 'scene' | 'chapter' | 'book' = 'auto') {
    const ed = view()
    if (!ed) {
      queued = kind
      return
    }
    stop()
    if (!(await loadVoices())) return opts.say(opts.noVoice(opts.lang()), READ_ALOUD_FIX)
    const size = ed.state.doc.content.size
    const { from, to, empty } = ed.state.selection
    following.value = ui.speech.follow
    const first =
      kind === 'chapter' ? opts.first() : kind === 'book' ? (opts.bookFirst?.() ?? null) : null
    if (first && first !== opts.scene()) {
      // Read the chapter (or the book) from a later scene: start at its first one.
      scope.value = kind === 'book' ? 'book' : 'chapter'
      state.value = 'playing'
      pending = first
      opts.open(first)
      return
    }
    if (kind === 'auto' && !empty) {
      scope.value = 'selection'
      end = to
      chunks = build({ from, to, clipStart: true, clipEnd: true })
    } else {
      scope.value = kind === 'chapter' || kind === 'book' ? kind : 'scene'
      end = size
      chunks = kind === 'auto' ? build({ from, to: size }) : []
      // The caret at the end of the scene, where it lands when one opens: read it all.
      if (!chunks.length) chunks = build({ from: 0, to: size })
    }
    if (!chunks.length && scope.value !== 'chapter' && scope.value !== 'book') return stop()
    void playFrom(0)
  }

  function pause() {
    if (state.value !== 'playing') return
    run++
    if (listen) void listen.pause().catch(() => {})
    else speaker.stop()
    state.value = 'paused'
    mark({ word: null })
  }

  function resume() {
    const ed = view()
    if (!ed || state.value !== 'paused') return
    const sel = ed.state.selection
    if (moved && !sel.empty) return void read('auto')
    const selection = scope.value === 'selection'
    chunks = build({
      from: moved ? sel.from : resumeAt,
      to: end,
      clipStart: selection && !moved,
      clipEnd: selection,
    })
    void playFrom(0)
  }

  function toggle() {
    if (state.value === 'playing') pause()
    else if (state.value === 'paused') resume()
    else void read('auto')
  }

  function stop() {
    run++
    pending = null
    nativeId = 0
    crossing = null
    passages = []
    cancelAnimationFrame(frame)
    frame = 0
    speaker.stop()
    if (state.value !== 'idle') mark({ sentence: null, word: null })
    state.value = 'idle'
  }

  /** The sentence before or after the one being read. */
  function skip(by: -1 | 1) {
    if (state.value === 'idle') return
    if (state.value === 'paused' && moved) {
      resume()
      return
    }
    const i = Math.min(Math.max(index + by, 0), chunks.length)
    void playFrom(i)
  }

  /** A new speed or voice applies from the start of the sentence being read. */
  function restart() {
    if (state.value === 'playing') void playFrom(index)
  }
  function setRate(rate: number) {
    ui.setSpeech({ rate })
    restart()
  }
  function setVoice(id: string) {
    ui.setVoice(opts.lang(), id)
    voice.value = forLang.value.find((v) => v.id === id) ?? voice.value
    restart()
  }

  function backToReading() {
    following.value = true
    const c = chunks[index]
    if (c) follow(c.from)
  }

  // ------------------------------------------------------------ the writer's hands

  function onPointer(e: MouseEvent) {
    // A finger on a line being read: the reading goes there, and no keyboard comes up over it.
    if (touch && state.value === 'playing') {
      const ed = view()
      const at = ed?.view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos
      const i = at === undefined ? -1 : chunks.findIndex((c) => !c.pause && c.to >= at)
      e.preventDefault()
      if (i >= 0) {
        following.value = ui.speech.follow
        void playFrom(i)
      }
      return
    }
    moved = true
    pause()
  }
  function onKey(e: KeyboardEvent) {
    if (state.value === 'idle' || matches(e, shortcuts.keys('read-aloud'), opts.mac)) return
    if (['Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(e.key)) return
    moved = true
    pause()
  }
  // Double-click a word while paused: read on from there.
  function onDouble() {
    if (state.value !== 'paused') return
    setTimeout(() => {
      const ed = view()
      if (!ed) return
      chunks = build({
        from: ed.state.selection.from,
        to: end,
        clipStart: true,
        clipEnd: scope.value === 'selection',
      })
      void playFrom(0)
    })
  }
  function onTransaction({ transaction: tr }: EditorEvents['transaction']) {
    if (state.value === 'idle' || !tr.docChanged) return
    end = tr.mapping.map(end)
    resumeAt = tr.mapping.map(resumeAt)
    // Text changed under the voice (a paste, Shiro writing): stop reading what is no longer there.
    if (tr.getMeta('addToHistory') !== false) {
      moved = true
      pause()
    }
  }
  function onScroll() {
    if (state.value !== 'idle') following.value = false
  }

  function unbind() {
    if (bound && !bound.isDestroyed) {
      bound.off('transaction', onTransaction)
      bound.view.dom.removeEventListener('mousedown', onPointer)
      bound.view.dom.removeEventListener('keydown', onKey)
      bound.view.dom.removeEventListener('dblclick', onDouble)
    }
    box?.removeEventListener('wheel', onScroll)
    box?.removeEventListener('touchmove', onScroll)
    bound = null
    box = null
  }

  /** A scene's editor is ready: listen to it, and carry a chapter reading on into it. */
  function ready(ed: Editor) {
    unbind()
    bound = ed
    ed.on('transaction', onTransaction)
    ed.view.dom.addEventListener('mousedown', onPointer)
    ed.view.dom.addEventListener('keydown', onKey)
    ed.view.dom.addEventListener('dblclick', onDouble)
    box = scroller(ed.view.dom)
    box?.addEventListener('wheel', onScroll, { passive: true })
    box?.addEventListener('touchmove', onScroll, { passive: true })
    if (crossing && crossing === opts.scene()) {
      // The shell read on into this scene: the text catches up with the voice.
      crossing = null
      end = ed.state.doc.content.size
      chunks = build({ from: 0, to: end })
      index = 0
      showSaid()
    } else if (pending && pending === opts.scene()) {
      pending = null
      end = ed.state.doc.content.size
      chunks = build({ from: 0, to: end })
      void playFrom(0)
    } else if (state.value !== 'idle') stop()
    else if (queued) void read(queued)
    queued = null
  }

  // Esc stops, unless something else (a menu, a dialog, the Write bar) took it.
  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.defaultPrevented && state.value !== 'idle') stop()
  }
  onMounted(() => window.addEventListener('keydown', onWindowKey))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onWindowKey)
    stop()
    unheard?.()
    unbind()
  })

  return {
    state,
    scope,
    following,
    voice,
    voices: forLang,
    read,
    toggle,
    pause,
    stop,
    skip,
    setRate,
    setVoice,
    backToReading,
    ready,
    loadVoices,
  }
}
