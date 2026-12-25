import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { detectLocale } from '../i18n/locale'
import { pickVoice, useSpeaker } from '../speech'
import { speakable, wordLength } from '../voice/speakable'
import { useUiStore } from './ui'

/** A reply to read: its text as it stands now, and whether Shiro is done writing it. */
export interface Spoken {
  id: string
  text: () => string
  done: () => boolean
}

/** The words being read: the sentence, and inside it the word. Offsets in the reply's text. */
export interface Reading {
  turn: string
  from: number
  to: number
  word?: { from: number; to: number }
}

const WAIT_MS = 120

/**
 * Shiro's replies read aloud in the chat (docs/ai/chat-voice.md), with the voices of read aloud:
 * the ones on this device, never a server's. A reply is read one sentence at a time, as it is
 * written, and the sentence and word being read are marked in the conversation. One reply reads
 * at a time; a reply to a spoken message waits for the one before it.
 */
export const useChatVoiceStore = defineStore('chatVoice', () => {
  const ui = useUiStore()
  const speaker = useSpeaker()

  /** The reply being read, by its turn. */
  const speaking = ref<string | null>(null)
  const reading = shallowRef<Reading | null>(null)
  /** Whether this device has a voice for the interface's language; null until it is known. */
  const voiced = ref<boolean | null>(null)

  let run = 0
  let queue: Spoken[] = []

  const lang = () => ui.locale ?? detectLocale()
  async function voice() {
    const v = pickVoice(await speaker.voices(), lang(), ui.speech.voices[lang()])
    voiced.value = !!v
    return v
  }
  void voice().catch(() => (voiced.value = false))

  async function read(job: Spoken, my: number) {
    const v = await voice()
    if (!v || my !== run) return
    speaking.value = job.id
    let cursor = 0
    while (my === run) {
      const done = job.done()
      const ahead = speakable(job.text(), lang()).filter((u) => u.from >= cursor)
      const next = ahead[0]
      // The last sentence may still be growing: it is read once another follows, or at the end.
      if (!next || (ahead.length === 1 && !done)) {
        if (!next && done) break
        await new Promise((r) => setTimeout(r, WAIT_MS))
        continue
      }
      cursor = next.to
      reading.value = { turn: job.id, from: next.from, to: next.to }
      await speaker.speak(next.say, {
        voice: v,
        rate: ui.speech.rate,
        onWord: (index, length) => {
          if (my !== run || !ui.speech.words) return
          const n = length || wordLength(next.say, index)
          reading.value = {
            turn: job.id,
            from: next.from,
            to: next.to,
            word: { from: next.at(index), to: next.at(index + n - 1) + 1 },
          }
        },
      })
    }
  }
  async function drain(my: number) {
    while (my === run && queue.length) await read(queue.shift()!, my)
    if (my !== run) return
    speaking.value = null
    reading.value = null
  }

  /** Reads this reply now, in place of whatever was being read. */
  function play(job: Spoken) {
    stop()
    queue = [job]
    void drain(run)
  }
  /** Reads this reply after the one being read: replies to spoken messages, in their order. */
  function follow(job: Spoken) {
    if (speaking.value || queue.length) queue.push(job)
    else play(job)
  }
  function stop() {
    run++
    queue = []
    if (speaking.value) speaker.stop()
    speaking.value = null
    reading.value = null
  }

  return { speaking, reading, voiced, play, follow, stop }
})
