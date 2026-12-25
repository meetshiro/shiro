/**
 * Dictation through Shiro Cloud (docs/ai/chat-voice.md, "On the web"): where the device has no
 * recogniser of its own (the web app), the microphone's sound goes over one WebSocket at
 * `/dictation` on the sync host, and Shiro Cloud passes it to Deepgram and the words back. The
 * sound is neither stored nor used to train a model (Deepgram's `mip_opt_out`), and a minute is
 * charged in credits as other hosted AI is.
 *
 * The client says `hello` first, then sends the sound as binary frames of 16 kHz mono 16-bit
 * little-endian samples, and `stop` when the writer is done. The server answers `ready`, `words`
 * as they are heard, and `done` once the last words came, or `refused` and closes.
 */

export const DICTATION_PATH = '/dictation'
/** Samples a second in the binary frames. */
export const DICTATION_RATE = 16000
/** Credits one started minute of cloud dictation takes (Deepgram Nova-3, about $0.009). */
export const DICTATION_CREDITS_PER_MINUTE = 10
/** A session ends on its own after this long; the next press starts another. */
export const DICTATION_LONGEST_SECONDS = 10 * 60
/** The most of the book's names a session takes as hints. */
export const DICTATION_MAX_TERMS = 100

export type DictationRefusal =
  /** Not signed in from an app. */
  | 'auth'
  /** Hosted AI is not part of this account (no plan, no free allowance). */
  | 'plan'
  /** The month's allowance and the credits are used. */
  | 'credits'
  /** Not set up on this server. */
  | 'off'
  | 'bad'
  /** The longest session was reached. */
  | 'limit'
  /** Deepgram failed or could not be reached. */
  | 'failed'

export type DictationClientMessage =
  | {
      t: 'hello'
      token: string
      /** en, fr, de, es. */
      lang: string
      /** The book's names, so they come out spelled as the World spells them. */
      terms?: string[]
      client?: string
    }
  | { t: 'stop' }

export type DictationServerMessage =
  | { t: 'ready' }
  | { t: 'words'; text: string; final: boolean }
  | { t: 'done'; seconds: number; credits: number }
  | { t: 'refused'; reason: DictationRefusal }

/** Credits for a session of this many seconds of sound: each started minute, none for nothing. */
export function dictationCredits(seconds: number): number {
  if (!(seconds > 0.5)) return 0
  return Math.ceil(seconds / 60) * DICTATION_CREDITS_PER_MINUTE
}
