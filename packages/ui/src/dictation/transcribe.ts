import { editCapture, type InboxItem, type VaultFs, langOf } from '@shiro/core'
import { transcribeHere, type LocalDictation, type NativeDictation } from './index'
import { decodeMemo } from './memo'

const SOUND = /\.(mp3|m4a|wav|ogg|webm|aac)$/i

/**
 * Writes a voice memo's words into its Inbox item, on this device, with dictation's recogniser:
 * the Inbox's sheet and the desktop's capture window both do it this way. The recording stays
 * with the item. Returns the words ('' when nothing was said); fails with dictation's codes.
 */
export async function transcribeMemo(
  fs: VaultFs,
  item: InboxItem,
  native: NativeDictation,
  o: {
    /** The book's language; without one, the device's. */
    language?: string
    model?: string | null
    /** The book's names, so the recogniser spells them. */
    names?: string[]
    /** Hears of the transcription once it ends, for the AI history. */
    heard?: (d: LocalDictation) => void
  },
): Promise<string> {
  const audio = item.attachments.find((p) => SOUND.test(p))
  if (!native.transcribe || !audio)
    throw Object.assign(new Error('unavailable'), { reason: 'unavailable' })
  const pcm = await decodeMemo(await fs.readBytes(audio))
  const names = o.names ?? []
  const lang = langOf(o.language ?? globalThis.navigator?.language ?? 'en')
  const words = (
    await transcribeHere(
      native,
      { lang, model: o.model ?? null, prompt: names.join(', '), phrases: names, pcm },
      o.heard,
    )
  ).trim()
  if (words) {
    const body = item.body.trim()
    await editCapture(fs, item, body ? `${body}\n\n${words}` : words)
  }
  return words
}
