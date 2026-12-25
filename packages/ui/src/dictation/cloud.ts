import {
  clientTag,
  DICTATION_MAX_TERMS,
  DICTATION_PATH,
  DICTATION_RATE,
  type DictationRefusal,
  type DictationServerMessage,
} from '@shiro/core'
import type { Cloud } from '../cloud/cloud'
import type { DictationError, Recogniser } from './index'
import { DictationFailure } from './index'

/**
 * Dictation through Shiro Cloud, where the device has no recogniser of its own (the web app):
 * the microphone's sound goes to `/dictation` on the sync host as 16 kHz samples, Deepgram
 * writes it out there, and the words come back as they are heard (public core sync/dictation.ts).
 * It takes AI credits by the minute, as other hosted AI does.
 */

/** How long the server may take to say it is listening. */
export const CLOUD_READY_MS = 10_000
/** How long the last words may take once the writer stopped. */
export const CLOUD_DONE_MS = 6_000
/** A level this loud is somebody speaking, for the bar's light. */
const SPEAKING = 0.02

export interface CloudDictationOptions {
  /** The sync host, `wss://sync.meetshiro.com`. */
  url(): string
  /** The session token; null when signed out or Shiro may not be reached. */
  token(): string | null
  /** The app's version tag, so a too old one is told. */
  client?(): string | null
  /** For tests: the socket and the microphone. */
  WebSocket?: typeof WebSocket
  microphone?(onSamples: (samples: Float32Array, rate: number) => void): Promise<() => void>
}

/** Why the server would not listen, as the writer is told. */
export function refusalReason(r: DictationRefusal): DictationError {
  switch (r) {
    case 'auth':
      return 'signed-out'
    case 'plan':
    case 'credits':
      return 'no-credits'
    case 'off':
      return 'unavailable'
    default:
      return 'failed'
  }
}

/** Mono samples at any rate to 16 kHz, 16-bit, carrying a fraction over between chunks. */
export function resampler(): (samples: Float32Array, rate: number) => Int16Array {
  let at = 0
  return (samples, rate) => {
    const step = rate / DICTATION_RATE
    const out = new Int16Array(Math.max(0, Math.ceil((samples.length - at) / step)))
    let n = 0
    for (; at < samples.length; at += step) {
      const v = Math.max(-1, Math.min(1, samples[Math.floor(at)]!))
      out[n++] = Math.round(v * 32767)
    }
    at -= samples.length
    return out.subarray(0, n)
  }
}

/** The worklet that hands the microphone's samples over, as a module made here. */
const WORKLET = `class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0]
    if (ch) this.port.postMessage(ch.slice(0))
    return true
  }
}
registerProcessor('shiro-tap', Tap)`

/** Opens the microphone and calls back with its samples; resolves to what closes it. */
async function openMicrophone(
  onSamples: (samples: Float32Array, rate: number) => void,
): Promise<() => void> {
  if (!globalThis.navigator?.mediaDevices?.getUserMedia || typeof AudioContext !== 'function')
    throw new DictationFailure('unavailable')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    })
  } catch (e) {
    const name = (e as { name?: string }).name
    throw new DictationFailure(
      name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'no-microphone',
    )
  }
  const ctx = new AudioContext()
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }))
  try {
    await ctx.audioWorklet.addModule(url)
  } finally {
    URL.revokeObjectURL(url)
  }
  const source = ctx.createMediaStreamSource(stream)
  const tap = new AudioWorkletNode(ctx, 'shiro-tap')
  tap.port.onmessage = (e: MessageEvent<Float32Array>) => onSamples(e.data, ctx.sampleRate)
  source.connect(tap)
  return () => {
    tap.port.onmessage = null
    source.disconnect()
    tap.disconnect()
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close().catch(() => {})
  }
}

/** Shiro Cloud's recogniser (Deepgram), for a signed-in device with none of its own. */
export function cloudRecogniser(o: CloudDictationOptions): Recogniser {
  return {
    kind: 'cloud',
    async ready() {
      return o.token() ? 'ready' : 'unavailable'
    },
    async start({ lang, terms }, on) {
      const token = o.token()
      if (!token) throw new DictationFailure('signed-out')
      const WS = o.WebSocket ?? globalThis.WebSocket
      const ws = new WS(`${o.url().replace(/\/+$/, '')}${DICTATION_PATH}`)
      ws.binaryType = 'arraybuffer'

      // Sound heard before the socket opens waits, so the first words are not lost.
      const waiting: ArrayBuffer[] = []
      const resample = resampler()
      let speaking = false
      const send = (samples: Float32Array, rate: number) => {
        const pcm = resample(samples, rate)
        if (!pcm.length) return
        let sum = 0
        for (const v of samples) sum += v * v
        const loud = Math.sqrt(sum / samples.length) > SPEAKING
        if (loud !== speaking) on.sound?.((speaking = loud))
        const bytes = pcm.slice().buffer
        if (ws.readyState === WS.OPEN) ws.send(bytes)
        else if (ws.readyState === WS.CONNECTING && waiting.length < 200) waiting.push(bytes)
      }

      let release: (() => void) | null = null
      /** Listening started: a failure from here on is told through `on.error`. */
      let started = false
      let stopping = false
      let ended = false
      let finished: (() => void) | null = null
      const end = (e?: DictationError) => {
        if (ended) return
        ended = true
        release?.()
        release = null
        on.partial('')
        if (e && started && !stopping) on.error(e)
        finished?.()
        if (ws.readyState === WS.OPEN || ws.readyState === WS.CONNECTING) ws.close()
      }

      const listening = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new DictationFailure('failed'))
          ws.close()
        }, CLOUD_READY_MS)
        let ready = false
        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              t: 'hello',
              token,
              lang,
              terms: terms.slice(0, DICTATION_MAX_TERMS).map((t) => t.text),
              ...(o.client?.() ? { client: o.client() } : {}),
            }),
          )
          for (const b of waiting.splice(0)) ws.send(b)
        }
        ws.onmessage = (e: MessageEvent) => {
          if (typeof e.data !== 'string') return
          let m: DictationServerMessage
          try {
            m = JSON.parse(e.data) as DictationServerMessage
          } catch {
            return
          }
          if (m.t === 'ready') {
            ready = true
            clearTimeout(timer)
            resolve()
          } else if (m.t === 'words') {
            if (m.final) {
              if (m.text.trim()) on.final(m.text)
              on.partial('')
            } else on.partial(m.text)
          } else if (m.t === 'done') end()
          else if (m.t === 'refused' && m.reason !== 'limit') {
            const why = refusalReason(m.reason)
            if (!ready) {
              clearTimeout(timer)
              reject(new DictationFailure(why))
            }
            end(why)
          }
        }
        ws.onclose = () => {
          if (!ready) {
            clearTimeout(timer)
            reject(new DictationFailure('failed'))
          }
          end(stopping ? undefined : 'failed')
        }
      })

      // The microphone opens while the socket connects: asking for both at once saves a beat.
      const mic = (o.microphone ?? openMicrophone)(send)
      mic.catch(() => {})
      listening.catch(() => {})
      try {
        release = (await Promise.all([mic, listening]))[0]
        if (ended) throw new DictationFailure('failed')
      } catch (e) {
        stopping = true
        end()
        void mic.then(
          (close) => close(),
          () => {},
        )
        throw e instanceof DictationFailure ? e : new DictationFailure('failed')
      }
      started = true

      return {
        stop() {
          if (ended) return Promise.resolve()
          stopping = true
          release?.()
          release = null
          return new Promise<void>((resolve) => {
            finished = resolve
            if (ws.readyState === WS.OPEN) ws.send(JSON.stringify({ t: 'stop' }))
            // The last words are not waited for without end.
            setTimeout(() => end(), CLOUD_DONE_MS)
          })
        },
      }
    },
  }
}

/** Shiro Cloud's recogniser for this app's account, or none while it is signed out. */
export function cloudRecogniserOf(cloud: Cloud | undefined): Recogniser | null {
  if (!cloud?.signedIn) return null
  return cloudRecogniser({
    url: () => cloud.syncUrl,
    token: () => cloud.token,
    client: () => clientTag() ?? null,
  })
}
