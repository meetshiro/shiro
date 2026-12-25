import type { VocabularyTerm } from '@shiro/core'

/**
 * Dictation's recognisers, each primed with the book's names: Whisper in the desktop shell (the
 * prompt) and the phone's own recogniser in the phone shell (contextual strings) run on the
 * device; the web app, which has neither, dictates through Shiro Cloud (Deepgram, `cloud.ts`,
 * keyterms), on AI credits.
 */

export type DictationLang = 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'

/** Why listening stopped or never started. */
export type DictationError =
  /** The writer, or the system, refused the microphone. */
  | 'denied'
  | 'no-microphone'
  /** No speech model yet (desktop): one is downloaded from Settings. */
  | 'no-model'
  /** No recogniser on this device that keeps the voice here, for this language. */
  | 'unavailable'
  /** Dictating through Shiro Cloud needs the writer signed in (web). */
  | 'signed-out'
  /** Dictating through Shiro Cloud takes AI credits, and none are left (web). */
  | 'no-credits'
  | 'failed'

export interface DictationEvents {
  /** What is still being heard; it may change before it settles. */
  partial(text: string): void
  /** Words the recogniser settled on, in order. */
  final(text: string): void
  /** Whether there is sound at the microphone, for the bar's light. */
  sound?(on: boolean): void
  /** Listening stopped on its own. */
  error(e: DictationError): void
}

export interface DictationStart {
  lang: DictationLang
  /** The book's names and words, the ones in the scene first. */
  terms: VocabularyTerm[]
  /** Whisper's prompt: the names, then the last words before the caret. */
  prompt: string
}

export interface Listening {
  /** Stops listening; what was heard so far still arrives as `final` before this resolves. */
  stop(): Promise<void>
}

export interface Recogniser {
  /** `whisper`: the desktop's own model; `system`: the phone's recogniser; `cloud`: Shiro Cloud. */
  kind: 'whisper' | 'system' | 'cloud'
  /** Whether it can start for a language now, or needs a download first. */
  ready(lang: DictationLang): Promise<'ready' | 'download' | 'unavailable'>
  start(opts: DictationStart, on: DictationEvents): Promise<Listening>
}

/** A speech model file for Whisper (desktop). */
export interface SpeechModel {
  id: string
  file: string
  url: string
  /** Megabytes. */
  size: number
  /** Gigabytes of memory it wants to run at speed. */
  memory: number
}

/**
 * Whisper's multilingual models from whisper.cpp, smallest first. English-only models would miss
 * French books, so none is offered. Downloads come from Hugging Face, as local AI models do.
 */
export const SPEECH_MODELS: SpeechModel[] = [
  {
    id: 'base',
    file: 'ggml-base.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin',
    size: 148,
    memory: 4,
  },
  {
    id: 'small',
    file: 'ggml-small.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
    size: 488,
    memory: 8,
  },
  {
    id: 'turbo',
    file: 'ggml-large-v3-turbo-q5_0.bin',
    url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin',
    size: 574,
    memory: 16,
  },
]

/** The model this computer runs at the pace of speech. */
export function recommendedSpeechModel(hw: {
  memory: number
  appleSilicon?: boolean
}): SpeechModel {
  if (hw.appleSilicon && hw.memory >= 16) return SPEECH_MODELS[2]!
  return hw.memory >= 8 ? SPEECH_MODELS[1]! : SPEECH_MODELS[0]!
}

/** The shell's own recogniser, through the backend (desktop: Whisper; phone: the system's). */
export interface NativeDictation {
  kind: 'whisper' | 'system'
  /** Whisper files in the models folder (desktop). */
  models?(): Promise<{ file: string; size: number }[]>
  ready(lang: DictationLang, model: string | null): Promise<'ready' | 'download' | 'unavailable'>
  start(
    opts: DictationStart & { model: string | null },
    on: DictationEvents,
  ): Promise<{ stop(): Promise<void> }>
  /**
   * Transcribes a recording already made (a voice memo), on this device: 16 kHz mono samples in,
   * the words out. Absent where the device cannot (the browser). Fails with the same codes.
   */
  transcribe?(opts: {
    lang: DictationLang
    model: string | null
    /** Whisper's prompt: the book's names. */
    prompt: string
    /** The phone recogniser's hints: the book's names. */
    phrases: string[]
    pcm: Int16Array
  }): Promise<string>
}

/**
 * The recognisers this device dictates with: its own (Whisper on the desktop, the phone's), or,
 * with none, Shiro Cloud's when the writer is signed in (the web app).
 */
export function recognisersFor(o: {
  native: NativeDictation | undefined
  model: () => string | null
  cloud: Recogniser | null
  /** Hears of each dictation made on this device, for the AI history (`LocalDictation`). */
  heard?: (d: LocalDictation) => void
}): Recogniser[] {
  if (o.native) return [nativeRecogniser(o.native, o.model, o.heard)]
  return o.cloud ? [o.cloud] : []
}

/**
 * A dictation this device's own recogniser made, once it ends: Shiro Cloud writes its own to the
 * AI history, and this is the line for the ones that never left the device.
 */
export interface LocalDictation {
  kind: 'whisper' | 'system'
  /** The Whisper model's file, when it is Whisper. */
  model: string | null
  started: number
  ms: number
  /** A recording written out afterwards: how long the recording is, not how long it took. */
  seconds?: number
  status: 'ok' | 'failed'
}

/**
 * Writes out a recording already made (a voice memo, a voice note in the chat) with the device's
 * own recogniser, and tells the AI history it did (`heard`), as live dictation does.
 */
export async function transcribeHere(
  n: NativeDictation,
  o: Parameters<NonNullable<NativeDictation['transcribe']>>[0],
  heard?: (d: LocalDictation) => void,
): Promise<string> {
  if (!n.transcribe) throw new DictationFailure('unavailable')
  const started = Date.now()
  const tell = (status: LocalDictation['status']) =>
    heard?.({
      kind: n.kind,
      model: o.model,
      started,
      ms: Date.now() - started,
      // Recordings are 16 kHz mono.
      seconds: o.pcm.length / 16_000,
      status,
    })
  try {
    const words = await n.transcribe(o)
    tell('ok')
    return words
  } catch (e) {
    tell('failed')
    throw e
  }
}

export function nativeRecogniser(
  n: NativeDictation,
  model: () => string | null,
  heard?: (d: LocalDictation) => void,
): Recogniser {
  return {
    kind: n.kind,
    ready: (lang) => n.ready(lang, model()).catch(() => 'unavailable' as const),
    async start(opts, on) {
      const started = Date.now()
      const file = model()
      let told = false
      const tell = (status: LocalDictation['status']) => {
        if (told) return
        told = true
        heard?.({ kind: n.kind, model: file, started, ms: Date.now() - started, status })
      }
      const s = await n.start(
        { ...opts, model: file },
        {
          ...on,
          error(e) {
            tell('failed')
            on.error(e)
          },
        },
      )
      return {
        async stop() {
          try {
            await s.stop()
          } finally {
            tell('ok')
          }
        },
      }
    },
  }
}

/** A recogniser could not start; `reason` says why, for the writer. */
export class DictationFailure extends Error {
  constructor(public reason: DictationError) {
    super(reason)
  }
}

const REASONS: DictationError[] = [
  'denied',
  'no-microphone',
  'no-model',
  'unavailable',
  'signed-out',
  'no-credits',
  'failed',
]

/** Why a start failed: a `DictationFailure`, or anything with one of its reasons (a shell's). */
export function failureReason(e: unknown): DictationError {
  const reason = (e as { reason?: unknown } | null)?.reason
  return REASONS.includes(reason as DictationError) ? (reason as DictationError) : 'failed'
}
