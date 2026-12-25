import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { pickVoice, useSpeaker, voicesFor, type Voice } from '../speech'
import { useUiStore } from '../stores/ui'
import { READ_ALOUD_FIX, type SettingsPlace } from './useOpenSettings'

/** One sentence of a paragraph, as read aloud. */
export interface TextSentence {
  para: number
  text: string
}

/** Splits paragraphs into the sentences read one at a time, in the language's own rules. */
export function sentencesOf(paragraphs: string[], lang: string): TextSentence[] {
  let seg: Intl.Segmenter | null = null
  try {
    seg = new Intl.Segmenter(lang, { granularity: 'sentence' })
  } catch {
    seg = null
  }
  const out: TextSentence[] = []
  paragraphs.forEach((p, para) => {
    const parts = seg ? [...seg.segment(p)].map((s) => s.segment) : [p]
    for (const text of parts) if (text.trim()) out.push({ para, text: text.trim() })
  })
  return out
}

/**
 * Read aloud for plain paragraphs (a translation, side by side): one sentence at a time, in the
 * text's own language with the writer's voice for it. The paragraph being read is the one shown.
 */
export function useReadText(opts: {
  /** The paragraphs, in reading order; an index is the caller's own. */
  paragraphs: () => { index: number; text: string }[]
  lang: () => string
  /** Tells the writer why reading did not start, and where in Settings it is fixed. */
  say: (text: string, fix?: SettingsPlace) => void
  noVoice: (lang: string) => string
}) {
  const ui = useUiStore()
  const speaker = useSpeaker()
  const state = ref<'idle' | 'playing' | 'paused'>('idle')
  const voices = shallowRef<Voice[]>([])
  const voice = shallowRef<Voice | null>(null)
  const forLang = computed(() => voicesFor(voices.value, opts.lang()))
  /** The caller's index of the paragraph being read, or null. */
  const current = ref<number | null>(null)
  let chunks: TextSentence[] = []
  let order: number[] = []
  let at = 0
  let run = 0

  async function play(from: number) {
    const my = ++run
    speaker.stop()
    state.value = 'playing'
    for (at = from; at < chunks.length; at++) {
      if (my !== run) return
      const c = chunks[at]!
      current.value = order[c.para] ?? null
      if (!voice.value) return stop()
      await speaker.speak(c.text, { voice: voice.value, rate: ui.speech.rate })
      if (my !== run) return
    }
    if (my === run) stop()
  }

  /** Reads from the paragraph with this index, or from the start. */
  async function read(fromIndex: number | null = null) {
    stop()
    voices.value = await speaker.voices()
    voice.value = pickVoice(voices.value, opts.lang(), ui.speech.voices[opts.lang()])
    if (!voice.value) return opts.say(opts.noVoice(opts.lang()), READ_ALOUD_FIX)
    const paras = opts.paragraphs().filter((p) => p.text.trim())
    order = paras.map((p) => p.index)
    chunks = sentencesOf(
      paras.map((p) => p.text),
      opts.lang(),
    )
    if (!chunks.length) return
    const start = fromIndex === null ? -1 : order.indexOf(fromIndex)
    const first = start < 0 ? 0 : chunks.findIndex((c) => c.para === start)
    void play(Math.max(first, 0))
  }

  function toggle(fromIndex: number | null = null) {
    if (state.value === 'playing') {
      run++
      speaker.stop()
      state.value = 'paused'
    } else if (state.value === 'paused') void play(at)
    else void read(fromIndex)
  }

  function stop() {
    run++
    speaker.stop()
    state.value = 'idle'
    current.value = null
  }

  function skip(by: -1 | 1) {
    if (state.value === 'idle') return
    void play(Math.min(Math.max(at + by, 0), Math.max(chunks.length - 1, 0)))
  }

  function restart() {
    if (state.value === 'playing') void play(at)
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

  /** "Paragraph 3 of 12", for the player. */
  const where = computed(() => {
    const c = chunks[at]
    return c ? { n: c.para + 1, of: order.length } : null
  })

  onBeforeUnmount(stop)
  return {
    state,
    voice,
    voices: forLang,
    current,
    where,
    read,
    toggle,
    stop,
    skip,
    setRate,
    setVoice,
  }
}
