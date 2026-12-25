import { dictationPrompt, dictationVocabulary, loanWords, newId, langOf } from '@shiro/core'
import { snapNames } from '@shiro/editor'
import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useBackend } from '../../backend/types'
import {
  failureReason,
  recognisersFor,
  transcribeHere,
  type DictationError,
  type DictationLang,
  type Listening,
  type Recogniser,
} from '../../dictation'
import { cloudRecogniserOf } from '../../dictation/cloud'
import { canRecord, decodeMemo, memoClock, recordMemo, type Recording } from '../../dictation/memo'
import { detectLocale } from '../../i18n/locale'
import { useAiHistoryStore } from '../../stores/aiHistory'
import { useChatVoiceStore } from '../../stores/chatVoice'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import { keepRecording, peaksOf, type RecordedIn } from '../../voice/notes'

/** A press on the microphone held this long records a voice message; shorter, it dictates. */
export const HOLD_MS = 350
/** A voice message shorter than this was a slip of the hand. */
const SHORTEST_SECONDS = 0.6
/** Sliding this far from the button while recording drops the message on release. */
const AWAY_PX = 72
/** Hands-free: a pause this long after the last words sends them. */
export const PAUSE_MS = 1800
/** How often the level light and the waveform read the microphone. */
const METER_MS = 80

export type VoiceProblem = DictationError | 'no-words'

/**
 * Speaking to Shiro in the chat (docs/ai/chat-voice.md), with dictation's recognisers, so the
 * voice stays on this device and the book's names come out as the World spells them.
 *
 * - A press on the microphone dictates into the message box: the words show as they are heard,
 *   the writer can correct them, and sends them like any message.
 * - Holding it records a voice message, sent on release: the recording stays on this device and
 *   the conversation keeps its words.
 *
 * Either way the message is a spoken one, and Shiro reads its reply aloud.
 *
 * Hands-free, switched on while dictating, makes it a conversation: a pause sends what was said,
 * Shiro writes and reads its reply with the microphone closed, then the microphone opens again.
 */
export function useChatVoice(o: {
  draft: Ref<string>
  input: Ref<HTMLTextAreaElement | HTMLInputElement | undefined>
  /** Sends what is in the box, as Enter does. */
  send?: () => void
}) {
  const { draft, input } = o
  const backend = useBackend()
  const ui = useUiStore()
  const workspace = useWorkspaceStore()
  const shiro = useShiroStore()
  const speech = useChatVoiceStore()

  const state = ref<'idle' | 'starting' | 'listening' | 'recording' | 'transcribing'>('idle')
  /** How loud the microphone is, 0 to 1, while a message records. */
  const level = ref(0)
  /** Something reaches the microphone, while dictating. */
  const sound = ref(false)
  const clock = ref('0:00')
  /** Why listening stopped or did not start, until the next try. */
  const problem = ref<VoiceProblem | null>(null)
  /** The voice message just recorded, shown while its words are written out. */
  const pending = ref<{ seconds: number; peaks: number[] } | null>(null)

  /** People speak to Shiro in the interface's language, as they type to it. */
  const lang = (): DictationLang => langOf(ui.locale ?? detectLocale())

  function candidates(): Recogniser[] {
    return recognisersFor({
      native: backend.dictation,
      model: () => ui.dictation.model,
      cloud: cloudRecogniserOf(backend.cloud),
      heard: (d) => useAiHistoryStore().speech(d),
    })
  }

  /**
   * Whether this device has a recogniser at all: the microphone is offered only where it does.
   * Whether it can listen now, and keep the voice here, is asked when the writer presses it and
   * never before: a recogniser is not woken on a page the writer may never speak to (and some
   * browsers' own is fragile when asked), and the press says what is missing, as in Write.
   */
  const offered = computed(
    () => candidates().length > 0 || (canRecord() && !!backend.dictation?.transcribe),
  )

  async function pick(): Promise<Recogniser | DictationError> {
    let first: DictationError = 'unavailable'
    for (const r of candidates()) {
      const ready = await r.ready(lang()).catch(() => 'unavailable' as const)
      if (ready === 'ready') return r
      // The browser installs its own language pack when asked; Whisper needs a model first.
      if (ready === 'download' && r.kind === 'system') return r
      if (ready === 'download' && first === 'unavailable') first = 'no-model'
    }
    return first
  }

  /** The book's names, for the recogniser's prompt and for putting near misses right. */
  function vocabulary() {
    const w = workspace.world
    const terms = w
      ? dictationVocabulary({
          entries: w.list(),
          style: w.style,
          words: w.list('language').flatMap(loanWords),
          text: draft.value,
        })
      : []
    return { terms, names: terms.map((t) => t.text) }
  }
  const join = (a: string, b: string) =>
    a.trim() && b.trim() ? `${a.trimEnd()} ${b.trim()}` : a + b.trim()

  let session: Listening | null = null
  /** Bumped by every stop, so a start still on its way is dropped. */
  let run = 0
  /** The dictation whose words still go to the box: its last ones arrive after it stops. */
  let hearing = 0

  // ---------------------------------------------------------------- dictating into the box

  /** What the box held before, the words settled since, and what the box showed last. */
  let lead = ''
  let settled = ''
  let shown = ''
  function show(partial = '') {
    // The writer typed in the box meanwhile: their text is the new start.
    if (draft.value !== shown) {
      lead = draft.value
      settled = ''
    }
    shown = join(join(lead, settled), partial)
    draft.value = shown
  }

  async function dictate() {
    if (state.value !== 'idle') return
    const my = ++run
    problem.value = null
    speech.stop()
    state.value = 'starting'
    const r = await pick()
    if (my !== run) return
    if (typeof r === 'string') return fail(r)
    const { terms, names } = vocabulary()
    lead = draft.value
    settled = ''
    shown = draft.value
    hearing = my
    try {
      const s = await r.start(
        { lang: lang(), terms, prompt: dictationPrompt(terms, draft.value, lang()) },
        {
          partial: (text) => {
            if (my !== run) return
            show(text)
            // Still speaking: the pause starts over. (A recogniser clears what it was hearing
            // with an empty word once it settles: that is not speech.)
            if (text.trim()) unpause()
          },
          final: (text) => {
            if (hearing !== my) return
            const words = snapNames(text.trim(), names)
            if (!words) return
            // Read the box first, so words typed meanwhile are kept ahead of these.
            show()
            settled = join(settled, words)
            show()
            shiro.dictated = true
            pauseThenSend()
          },
          sound: (on) => (sound.value = on),
          error: (e) => {
            if (my !== run) return
            run++
            session = null
            fail(e)
          },
        },
      )
      if (my !== run) return void s.stop()
      session = s
      state.value = 'listening'
      input.value?.focus()
    } catch (e) {
      if (my === run) fail(failureReason(e))
    }
  }
  /** Stops listening; the last words heard still arrive, and the box is the writer's again. */
  async function done() {
    unpause()
    if (state.value !== 'listening' && state.value !== 'starting') return
    run++
    const s = session
    session = null
    state.value = 'idle'
    sound.value = false
    await s?.stop().catch(() => {})
    show()
    input.value?.focus()
  }
  function fail(e: VoiceProblem) {
    state.value = 'idle'
    sound.value = false
    level.value = 0
    problem.value = e
  }

  // ---------------------------------------------------------------- hands-free

  /** Hands-free is on: pauses send, and the microphone opens again after each reply. */
  const handsFree = ref(false)
  /** Where a hands-free exchange is: the message going, then Shiro writing and reading. */
  let turn: 'mine' | 'sending' | 'shiro' = 'mine'
  let pause: ReturnType<typeof setTimeout> | null = null
  function unpause() {
    if (pause) clearTimeout(pause)
    pause = null
  }
  /** The writer stopped speaking: after a moment of silence, what they said is sent. */
  function pauseThenSend() {
    unpause()
    if (!handsFree.value) return
    pause = setTimeout(() => {
      pause = null
      if (!handsFree.value || state.value !== 'listening' || !draft.value.trim()) return
      turn = 'sending'
      o.send?.()
    }, PAUSE_MS)
  }
  function setHandsFree(on: boolean) {
    handsFree.value = on
    turn = 'mine'
    if (on) pauseThenSend()
    else unpause()
  }
  // Shiro has written its reply and read it: the microphone opens for the writer's next words.
  watch(
    () => [handsFree.value, shiro.busy, speech.speaking, state.value] as const,
    ([on, busy, speaking, st]) => {
      if (!on) return
      if (turn === 'sending' && busy) turn = 'shiro'
      if (turn === 'shiro' && !busy && !speaking && st === 'idle') {
        turn = 'mine'
        void dictate()
      }
    },
  )

  // ---------------------------------------------------------------- a voice message

  let recording: Recording | null = null
  let meter: ReturnType<typeof setInterval> | null = null
  let levels: number[] = []
  /** Where the recording cannot be transcribed afterwards (a browser), it is heard as it goes. */
  let live: { session: Listening | null; words: string } | null = null

  function unmeter() {
    if (meter) clearInterval(meter)
    meter = null
    level.value = 0
  }

  /** The book the message being recorded was started in: its recording stays that book's. */
  let recordedIn: RecordedIn = { sealed: false }

  async function record() {
    if (state.value !== 'idle') return
    const my = ++run
    recordedIn = {
      ...(workspace.currentId ? { project: workspace.currentId } : {}),
      sealed: !!workspace.current?.e2e,
    }
    problem.value = null
    speech.stop()
    state.value = 'starting'
    const { terms, names } = vocabulary()
    try {
      // A recogniser that listens along, when this device cannot write a recording out after.
      if (!backend.dictation?.transcribe) {
        const r = await pick()
        if (my !== run) return
        if (typeof r === 'string') return fail(r)
        const heard: { session: Listening | null; words: string } = { session: null, words: '' }
        live = heard
        heard.session = await r.start(
          { lang: lang(), terms, prompt: dictationPrompt(terms, '', lang()) },
          {
            partial: () => {},
            final: (text) => (heard.words = join(heard.words, snapNames(text.trim(), names))),
            error: () => {},
          },
        )
      }
      const rec = await recordMemo(() => void finish())
      if (my !== run) {
        rec.cancel()
        void live?.session?.stop().catch(() => {})
        live = null
        return
      }
      recording = rec
      levels = []
      clock.value = '0:00'
      state.value = 'recording'
      meter = setInterval(() => {
        const v = rec.level()
        level.value = v
        levels.push(v)
        clock.value = memoClock(rec.elapsed())
      }, METER_MS)
    } catch (e) {
      void live?.session?.stop().catch(() => {})
      live = null
      if (my === run) fail(failureReason(e))
    }
  }

  /** Releases the recording: its words are written out on this device, then it is sent. */
  async function finish() {
    const rec = recording
    if (state.value !== 'recording' || !rec) return cancel()
    const my = ++run
    recording = null
    unmeter()
    const heard = live
    live = null
    const memo = await rec.stop()
    if (memo.seconds < SHORTEST_SECONDS || !memo.data.length) {
      void heard?.session?.stop().catch(() => {})
      state.value = 'idle'
      return
    }
    const note = { id: newId(), seconds: memo.seconds, peaks: peaksOf(levels) }
    pending.value = { seconds: note.seconds, peaks: note.peaks }
    state.value = 'transcribing'
    try {
      let words = ''
      const native = backend.dictation
      if (native?.transcribe) {
        const { names } = vocabulary()
        words = snapNames(
          (
            await transcribeHere(
              native,
              {
                lang: lang(),
                model: ui.dictation.model,
                prompt: names.slice(0, 100).join(', '),
                phrases: names.slice(0, 100),
                pcm: await decodeMemo(memo.data),
              },
              (d) => useAiHistoryStore().speech(d),
            )
          ).trim(),
          names,
        )
      } else if (heard) {
        await heard.session?.stop().catch(() => {})
        words = heard.words.trim()
      }
      if (my !== run) return
      if (!words) return fail('no-words')
      await keepRecording(note.id, { data: memo.data, mime: memo.mime }, recordedIn)
      state.value = 'idle'
      pending.value = null
      void shiro.send(words, [], { voice: note })
    } catch (e) {
      if (my === run) fail(failureReason(e))
    } finally {
      if (my === run) pending.value = null
    }
  }

  /** Drops what is being heard or recorded: nothing is kept and nothing is sent. */
  function cancel() {
    run++
    hearing = 0
    away.value = false
    unpause()
    handsFree.value = false
    turn = 'mine'
    recording?.cancel()
    recording = null
    void live?.session?.stop().catch(() => {})
    live = null
    void session?.stop().catch(() => {})
    session = null
    unmeter()
    pending.value = null
    sound.value = false
    state.value = 'idle'
  }

  // ---------------------------------------------------------------- the microphone button

  let hold: ReturnType<typeof setTimeout> | null = null
  let held = false
  /** While a message records, the pointer slid away from the button: letting go drops it. */
  const away = ref(false)
  function move(e: PointerEvent) {
    if (!held) return
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const dx = Math.max(r.left - e.clientX, e.clientX - r.right, 0)
    const dy = Math.max(r.top - e.clientY, e.clientY - r.bottom, 0)
    away.value = Math.hypot(dx, dy) > AWAY_PX
  }
  /** Pressed: a short press dictates (or stops dictating); held, it records a voice message. */
  function press(e: PointerEvent) {
    if (e.button !== 0) return
    // Pressed while it listens: the writer is done speaking, and with hands-free too.
    if (state.value === 'listening' || state.value === 'starting') {
      handsFree.value = false
      return void done()
    }
    if (state.value !== 'idle') return
    held = false
    ;(e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId)
    hold = setTimeout(() => {
      hold = null
      held = true
      if (canRecord()) void record()
    }, HOLD_MS)
  }
  function release() {
    if (hold) {
      clearTimeout(hold)
      hold = null
      return void dictate()
    }
    if (!held) return
    held = false
    // Released before the microphone opened, or away from the button: there is nothing to send.
    if (state.value === 'starting' || away.value) return cancel()
    void finish()
  }
  /** The pointer left for good (another window, the system took it): nothing is sent. */
  function abandon() {
    if (hold) clearTimeout(hold)
    hold = null
    if (held) cancel()
    held = false
  }
  /** From the keyboard, the button dictates: Enter or Space starts and stops it. */
  function toggle() {
    if (state.value === 'idle') void dictate()
    else if (state.value === 'listening' || state.value === 'starting') {
      handsFree.value = false
      void done()
    }
  }

  onBeforeUnmount(cancel)

  return {
    state,
    level,
    sound,
    clock,
    problem,
    pending,
    offered,
    handsFree,
    setHandsFree,
    away,
    press,
    move,
    release,
    abandon,
    toggle,
    done,
    cancel,
  }
}
