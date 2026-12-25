import {
  dictationPrompt,
  dictationVocabulary,
  loanWords,
  spellingOf,
  type VocabularyTerm,
} from '@shiro/core'
import {
  insertDictated,
  setHearing,
  spokenCommands,
  type SpellChecker,
  type Spoken,
} from '@shiro/editor'
import type { Editor, EditorEvents } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useBackend } from '../backend/types'
import {
  failureReason,
  recognisersFor,
  type DictationError,
  type Listening,
  type Recogniser,
} from '../dictation'
import { cloudRecogniserOf } from '../dictation/cloud'
import { useAiHistoryStore } from '../stores/aiHistory'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'

/** The built-in Rewrite action that tidies dictated words into prose. */
export const TIDY_ACTION = 'com.meetshiro.core/tidy'

/** How much of the text before the caret Whisper's prompt is cut from. */
const BEFORE = 1500

/**
 * Dictation in Write: speak and the words land at the caret, the book's names spelled as the
 * World spells them. What is still being heard shows greyed at the caret; the writer can click
 * elsewhere or type while listening and the words follow the caret. Once stopped, the dictated
 * passages can go through Tidy dictation, a Rewrite whose result is AI-assisted text.
 */
export function useDictation(opts: {
  editor: () => Editor | undefined
  lang: () => 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  locked: () => boolean
  speller: () => SpellChecker | null
  /** Tells the writer why listening stopped or did not start: `e` says what to set up, if anything. */
  say: (text: string, e: DictationError) => void
  message: (e: DictationError) => string
}) {
  const ui = useUiStore()
  const workspace = useWorkspaceStore()
  const backend = useBackend()

  const state = ref<'idle' | 'starting' | 'listening' | 'stopping'>('idle')
  /** Something reaches the microphone. */
  const sound = ref(false)
  const kind = ref<Recogniser['kind'] | null>(null)
  /** What was dictated since the bar opened, mapped through every edit since. */
  const ranges = shallowRef<{ from: number; to: number }[]>([])
  const open = computed(() => state.value !== 'idle' || ranges.value.length > 0)

  let session: Listening | null = null
  let terms: VocabularyTerm[] = []
  /** Words arrive faster than the dictionary checks them: they go in one at a time. */
  let queue: Promise<void> = Promise.resolve()
  let bound: Editor | null = null
  /** Bumped by stop, so a start still on its way is dropped. */
  let run = 0

  function view() {
    const ed = opts.editor()
    return ed && !ed.isDestroyed ? ed : null
  }

  /** The recognisers to try, in the writer's order of preference. */
  function candidates(): Recogniser[] {
    return recognisersFor({
      native: backend.dictation,
      model: () => ui.dictation.model,
      // A store's phone app listens on the device only, as its microphone prompt says.
      cloud: backend.store ? null : cloudRecogniserOf(backend.cloud),
      heard: (d) => useAiHistoryStore().speech(d),
    })
  }

  async function pick(
    lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
  ): Promise<Recogniser | DictationError> {
    let first: DictationError = 'unavailable'
    for (const r of candidates()) {
      const ready = await r.ready(lang)
      if (ready === 'ready') return r
      // The browser installs its own language pack when asked; Whisper needs a model first.
      if (ready === 'download' && r.kind === 'system') return r
      if (ready === 'download' && first === 'unavailable') first = 'no-model'
    }
    return first
  }

  function vocabulary(ed: Editor) {
    const w = workspace.world
    terms = w
      ? dictationVocabulary({
          entries: w.list(),
          style: w.style,
          words: w.list('language').flatMap(loanWords),
          text: ed.getText(),
        })
      : []
    const at = ed.state.selection.from
    const before = ed.state.doc.textBetween(Math.max(0, at - BEFORE), at, '\n', ' ')
    return dictationPrompt(terms, before, opts.lang())
  }

  async function start() {
    const ed = view()
    if (!ed || state.value !== 'idle') return
    if (opts.locked()) return
    const my = ++run
    state.value = 'starting'
    const lang = opts.lang()
    const r = await pick(lang)
    if (my !== run) return
    if (typeof r === 'string') return fail(r)
    const prompt = vocabulary(ed)
    try {
      const s = await r.start(
        { lang, terms, prompt },
        {
          partial: (text) => {
            const v = view()
            if (v && my === run) setHearing(v.view, text)
          },
          final: (text) => {
            queue = queue.then(() => commit(text)).catch(() => {})
          },
          sound: (on) => (sound.value = on),
          error: (e) => {
            if (my !== run) return
            run++
            session = null
            finish()
            fail(e)
          },
        },
      )
      if (my !== run) return void s.stop()
      session = s
      kind.value = r.kind
      state.value = 'listening'
      ed.commands.focus()
    } catch (e) {
      if (my === run) fail(failureReason(e))
    }
  }

  function fail(e: DictationError) {
    state.value = 'idle'
    sound.value = false
    opts.say(opts.message(e), e)
  }

  /** The dictionary's verdict on the words heard, for name snapping and capitals. */
  async function dictionary(text: string): Promise<((w: string) => boolean) | undefined> {
    const sp = opts.speller()
    if (!sp || !ui.editor.spellcheck) return undefined
    const words = [...new Set(text.match(/[\p{L}][\p{L}'’-]*/gu) ?? [])]
    const all = [...new Set([...words, ...words.map((w) => w.toLowerCase())])]
    const wrong = new Set(await sp.check(all).catch(() => all))
    return (w) => !wrong.has(w)
  }

  async function commit(text: string) {
    const ed = view()
    if (!ed || !text.trim() || opts.locked()) return
    const lang = opts.lang()
    const pieces: Spoken[] = ui.dictation.commands
      ? spokenCommands(text, lang)
      : [{ kind: 'text', text }]
    const isWord = await dictionary(text)
    const v = view()
    if (!v) return
    setHearing(v.view, '')
    let group: Spoken[] = []
    const flush = () => {
      const r = insertDictated(v.view, group, {
        lang,
        spelling: spellingOf({ language: lang, spelling: workspace.vault?.project.spelling }),
        typography: ui.editor.typography,
        dashes: ui.editor.dashes,
        names: terms.map((t) => t.text),
        isWord,
      })
      if (r) ranges.value = [...ranges.value, r]
      group = []
    }
    for (const p of pieces) {
      if (p.kind !== 'scratch') {
        group.push(p)
        continue
      }
      flush()
      scratch(v)
    }
    flush()
  }

  /** "Scratch that": the last words dictated go, if the writer has not changed them since. */
  function scratch(ed: Editor) {
    const last = ranges.value.at(-1)
    if (!last) return
    ranges.value = ranges.value.slice(0, -1)
    if (last.to > ed.state.doc.content.size) return
    ed.view.dispatch(ed.state.tr.delete(last.from, last.to).scrollIntoView())
  }

  function finish() {
    state.value = 'idle'
    sound.value = false
    const v = view()
    if (v) setHearing(v.view, '')
  }

  /** Stops listening; the words already heard still go in. The bar stays for Tidy. */
  async function stop() {
    if (state.value === 'idle') return
    run++
    const s = session
    session = null
    if (s) {
      state.value = 'stopping'
      await s.stop().catch(() => {})
    }
    await queue
    finish()
  }

  function toggle() {
    if (state.value === 'idle') void start()
    else void stop()
  }

  /** Stops and closes the bar. */
  async function close() {
    await stop()
    ranges.value = []
  }

  /** Selects what was dictated, from the first passage to the last, for Tidy dictation. */
  async function selectDictated(): Promise<boolean> {
    await stop()
    const ed = view()
    const list = ranges.value
    if (!ed || !list.length) return false
    const from = Math.min(...list.map((r) => r.from))
    const to = Math.max(...list.map((r) => r.to))
    if (to > ed.state.doc.content.size || from >= to) return false
    ranges.value = []
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, from, to)))
    ed.commands.focus()
    return true
  }

  function onTransaction({ transaction: tr }: EditorEvents['transaction']) {
    if (!tr.docChanged || !ranges.value.length) return
    ranges.value = ranges.value
      .map((r) => ({ from: tr.mapping.map(r.from, 1), to: tr.mapping.map(r.to, -1) }))
      .filter((r) => r.from < r.to)
  }

  function unbind() {
    if (bound && !bound.isDestroyed) bound.off('transaction', onTransaction)
    bound = null
  }

  /** A scene's editor is ready: listening and the dictated passages belonged to the last one. */
  function ready(ed: Editor) {
    if (bound === ed) return
    unbind()
    void close()
    bound = ed
    ed.on('transaction', onTransaction)
  }

  // Esc stops, unless something else (a menu, a dialog, the Write bar) took it.
  function onWindowKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.defaultPrevented && open.value) void close()
  }
  onMounted(() => window.addEventListener('keydown', onWindowKey))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onWindowKey)
    void close()
    unbind()
  })

  return {
    state,
    sound,
    kind,
    open,
    dictated: computed(() => ranges.value.length > 0),
    start,
    stop,
    toggle,
    close,
    selectDictated,
    ready,
  }
}
