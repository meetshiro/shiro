/**
 * Voice memos (research capture, phase 5): the writer records a thought in the Inbox and the
 * recording is kept as it is, a `voice` item. Its words are written later, on this device, by the
 * same recogniser dictation uses (Whisper on the desktop, the phone's own on iOS and Android),
 * never by a server. The recording is decoded here to 16 kHz mono, which every recogniser reads.
 */

/** A memo stops itself after this long. */
export const MEMO_LONGEST_SECONDS = 10 * 60

export interface Memo {
  data: Uint8Array
  /** `audio/webm`, `audio/mp4`… as the device recorded it. */
  mime: string
  /** The file name's extension for it, `.webm` or `.m4a`. */
  ext: string
  seconds: number
}

export interface Recording {
  /** Seconds since it started. */
  elapsed(): number
  /** How loud the microphone is now, 0 to 1, for the level light. */
  level(): number
  stop(): Promise<Memo>
  cancel(): void
}

/** Whether this device can record in the app (MediaRecorder and a microphone). */
export function canRecord(): boolean {
  return (
    typeof globalThis.MediaRecorder === 'function' &&
    !!globalThis.navigator?.mediaDevices?.getUserMedia
  )
}

/** The extension a recording's type is kept under; the Inbox knows these as sound. */
export function memoExt(mime: string): string {
  const m = mime.toLowerCase()
  if (m.includes('mp4') || m.includes('aac') || m.includes('m4a')) return '.m4a'
  if (m.includes('ogg')) return '.ogg'
  if (m.includes('wav')) return '.wav'
  return '.webm'
}

/** The name a memo's file gets: `Voice memo 0712.webm`. */
export function memoName(at: Date, ext: string): string {
  const hm = `${String(at.getHours()).padStart(2, '0')}${String(at.getMinutes()).padStart(2, '0')}`
  return `Voice memo ${hm}${ext}`
}

/** `1:05` for 65 seconds. */
export function memoClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Starts recording. Fails with `denied` when the microphone is refused, `no-microphone` when
 * there is none, `unavailable` where the device cannot record.
 */
export async function recordMemo(onLimit?: () => void): Promise<Recording> {
  if (!canRecord()) throw Object.assign(new Error('unavailable'), { reason: 'unavailable' })
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  } catch (e) {
    const name = (e as { name?: string }).name
    const reason =
      name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'no-microphone'
    throw Object.assign(new Error(reason), { reason })
  }
  const types = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']
  const type = types.find((t) => MediaRecorder.isTypeSupported?.(t))
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  const started = performance.now()
  // The level light: the microphone's loudness, read when asked.
  let meter: { ctx: AudioContext; an: AnalyserNode; buf: Float32Array<ArrayBuffer> } | null = null
  try {
    const ctx = new AudioContext()
    const an = ctx.createAnalyser()
    an.fftSize = 512
    ctx.createMediaStreamSource(stream).connect(an)
    meter = { ctx, an, buf: new Float32Array(an.fftSize) }
  } catch {
    meter = null
  }
  const release = () => {
    clearTimeout(limit)
    stream.getTracks().forEach((t) => t.stop())
    void meter?.ctx.close().catch(() => {})
  }
  const limit = setTimeout(() => onLimit?.(), MEMO_LONGEST_SECONDS * 1000)
  rec.start(1000)
  return {
    elapsed: () => (performance.now() - started) / 1000,
    level() {
      if (!meter) return 0
      meter.an.getFloatTimeDomainData(meter.buf)
      let sum = 0
      for (const v of meter.buf) sum += v * v
      return Math.min(1, Math.sqrt(sum / meter.buf.length) * 4)
    },
    stop() {
      return new Promise<Memo>((resolve) => {
        rec.onstop = async () => {
          release()
          const mime = (rec.mimeType || type || 'audio/webm').split(';')[0]!
          const blob = new Blob(chunks, { type: mime })
          resolve({
            data: new Uint8Array(await blob.arrayBuffer()),
            mime,
            ext: memoExt(mime),
            seconds: (performance.now() - started) / 1000,
          })
        }
        rec.stop()
      })
    },
    cancel() {
      rec.onstop = null
      if (rec.state !== 'inactive') rec.stop()
      release()
    },
  }
}

/** Mono samples at any rate to 16 kHz, 16-bit, as recognisers read them. */
export function toPcm16k(samples: Float32Array, rate: number): Int16Array {
  const ratio = rate / 16000
  const n = Math.floor(samples.length / ratio)
  const out = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    // An average over the samples each output sample stands for, so nothing aliases.
    const from = Math.floor(i * ratio)
    const to = Math.max(from + 1, Math.floor((i + 1) * ratio))
    let sum = 0
    for (let j = from; j < to && j < samples.length; j++) sum += samples[j]!
    const v = Math.max(-1, Math.min(1, sum / (to - from)))
    out[i] = Math.round(v * 32767)
  }
  return out
}

/** A recording file decoded to 16 kHz mono, with the webview's own decoder. */
export async function decodeMemo(data: Uint8Array): Promise<Int16Array> {
  const Ctx =
    globalThis.OfflineAudioContext ??
    (globalThis as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext
  if (!Ctx) throw Object.assign(new Error('unavailable'), { reason: 'unavailable' })
  const ctx = new Ctx(1, 1, 44100)
  const copy = data.slice().buffer
  const audio = await ctx.decodeAudioData(copy)
  const mono = new Float32Array(audio.length)
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const ch = audio.getChannelData(c)
    for (let i = 0; i < ch.length; i++) mono[i]! += ch[i]! / audio.numberOfChannels
  }
  return toPcm16k(mono, audio.sampleRate)
}

/** Int16 samples as base64, for a shell call. */
export function pcmBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
