import { useBackend, type Backend } from '../backend/types'
import { listenSpeech } from './native'

/**
 * Read aloud's voices: the ones the operating system already has, through Web Speech in the
 * webview, or through the desktop shell where the webview has none (Linux). Voices that speak
 * through a server (Chrome's Google voices, Edge's online ones) are never offered, so the text
 * stays on this device.
 */

/** A voice on this device. Ids start with `web:` (the webview's) or `native:` (the shell's). */
export interface Voice {
  id: string
  name: string
  /** A BCP 47 tag such as `fr-FR`. */
  lang: string
  default?: boolean
}

/** The shell's own voices. They report no words, so only the sentence is highlighted. */
export interface NativeSpeech {
  voices(): Promise<{ id: string; name: string; lang: string }[]>
  /** Resolves when the text is spoken, or stopped. */
  speak(text: string, voice: string, rate: number): Promise<void>
  stop(): Promise<void>
}

export interface SpeakOptions {
  voice: Voice
  /** 1 is the voice's normal speed. */
  rate: number
  /** A word starts, at this index of the text; some engines give no length. */
  onWord?: (charIndex: number, charLength?: number) => void
}

export interface Speaker {
  voices(): Promise<Voice[]>
  /** Resolves when the text is spoken, or stopped. */
  speak(text: string, opts: SpeakOptions): Promise<void>
  stop(): void
}

function synth(): SpeechSynthesis | null {
  return (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis ?? null
}

/** Chrome fills its list after a `voiceschanged`; others have it at once. */
function webVoices(): Promise<SpeechSynthesisVoice[]> {
  const s = synth()
  if (!s) return Promise.resolve([])
  const now = s.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => {
      s.removeEventListener('voiceschanged', done)
      clearTimeout(timer)
      resolve(s.getVoices())
    }
    const timer = setTimeout(done, 1500)
    s.addEventListener('voiceschanged', done)
  })
}

/** `only`: the shell's voices are the webview's too, and better (the iPhone app): offer them once. */
export function createSpeaker(native?: NativeSpeech, only = false): Speaker {
  // Kept while it speaks: Chrome drops the end event of an utterance nothing refers to.
  let current: SpeechSynthesisUtterance | null = null
  let finish: (() => void) | null = null
  return {
    async voices() {
      const web = (only ? [] : await webVoices())
        .filter((v) => v.localService)
        .map((v) => ({ id: `web:${v.voiceURI}`, name: v.name, lang: v.lang, default: v.default }))
      const shell = native ? await native.voices().catch(() => []) : []
      return [...web, ...shell.map((v) => ({ ...v, id: `native:${v.id}` }))]
    },
    speak(text, { voice, rate, onWord }) {
      if (voice.id.startsWith('native:'))
        return native
          ? native.speak(text, voice.id.slice(7), rate).catch(() => {})
          : Promise.resolve()
      const s = synth()
      const v = s?.getVoices().find((x) => `web:${x.voiceURI}` === voice.id)
      if (!s || !v) return Promise.resolve()
      return new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(text)
        u.voice = v
        u.lang = v.lang
        u.rate = rate
        u.onboundary = (e) => {
          if (current === u && e.name !== 'sentence')
            onWord?.(e.charIndex, e.charLength || undefined)
        }
        const end = () => {
          if (current === u) current = null
          if (finish === end) finish = null
          resolve()
        }
        u.onend = end
        u.onerror = end
        current = u
        finish = end
        s.speak(u)
      })
    },
    stop() {
      current = null
      finish?.()
      synth()?.cancel()
      void native?.stop().catch(() => {})
    },
  }
}

const speakers = new WeakMap<Backend, Speaker>()

/** One speaker per app, so a new reading always stops the last one. */
export function useSpeaker(): Speaker {
  const backend = useBackend()
  let s = speakers.get(backend)
  if (!s) {
    const listen = backend.native?.listen
    s = listen ? createSpeaker(listenSpeech(listen), true) : createSpeaker(backend.speech)
    speakers.set(backend, s)
  }
  return s
}

/** A voice's language without its region: `en-GB` and Android's `en_US` are both `en`. */
export function baseLang(tag: string): string {
  return tag.toLowerCase().replace('_', '-').split('-')[0] ?? ''
}

/** The voices for a book language: `en` matches `en-GB` and Android's `en_US`. */
export function voicesFor(list: Voice[], lang: string): Voice[] {
  return list.filter((v) => baseLang(v.lang) === lang).sort((a, b) => a.name.localeCompare(b.name))
}

/** The languages this device has a voice for, by their base code. */
export function voiceLanguages(list: Voice[]): string[] {
  return [...new Set(list.map((v) => baseLang(v.lang)).filter(Boolean))]
}

/**
 * A language's name in the interface's language, from the system's own list (Intl), so a new book
 * language needs no label in the app: `es` reads "Spanish" or "Espagnol".
 */
export function languageName(code: string, locale: string): string {
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
  } catch {
    return code
  }
}

/** A voice's region in the interface's language ("United Kingdom"), or '' without one. */
export function voiceRegion(tag: string, locale: string): string {
  const region = tag.replace('_', '-').split('-')[1]
  if (!region) return ''
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(region.toUpperCase()) ?? region
  } catch {
    return region
  }
}

/**
 * The voice to read a project in: the writer's choice when it is still installed, else the
 * system's default for the language, else one for the writer's own region.
 */
export function pickVoice(
  list: Voice[],
  lang: string,
  chosen: string | null | undefined,
): Voice | null {
  const mine = voicesFor(list, lang)
  const regions = (globalThis.navigator?.languages ?? []).map((l) => l.toLowerCase())
  return (
    mine.find((v) => v.id === chosen) ??
    mine.find((v) => v.default) ??
    mine.find((v) => regions.includes(v.lang.toLowerCase().replace('_', '-'))) ??
    mine[0] ??
    null
  )
}
