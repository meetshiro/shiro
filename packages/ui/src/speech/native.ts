import type { NativeListen } from '../native/types'
import type { NativeSpeech } from './index'

let last = 0
/** A number no other reading has. */
export const readingId = () => ++last

/** The shell's reader as a plain voice, one text at a time: a sample in Settings, a chat reply. */
export function listenSpeech(listen: NativeListen): NativeSpeech {
  return {
    voices: () => listen.voices(),
    speak(text, voice, rate) {
      const id = readingId()
      return new Promise<void>((resolve) => {
        const off = listen.on((e) => {
          if (e.id !== id || (e.kind !== 'ended' && e.kind !== 'stopped')) return
          off()
          resolve()
        })
        listen
          .start({ id, book: '', voice, rate, passages: [{ text, scene: '', title: '' }] })
          .catch(() => {
            off()
            resolve()
          })
      })
    },
    stop: () => listen.stop(),
  }
}
