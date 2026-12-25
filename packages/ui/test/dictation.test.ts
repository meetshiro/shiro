import { describe, expect, it } from 'vitest'
import {
  DictationFailure,
  failureReason,
  recognisersFor,
  recommendedSpeechModel,
  transcribeHere,
  type DictationError,
  type LocalDictation,
  type NativeDictation,
} from '../src/dictation'
import { cloudRecogniser, refusalReason, resampler } from '../src/dictation/cloud'

/** A socket that records what is sent and lets the test answer as the server. */
class FakeSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static made: FakeSocket[] = []
  readyState = 0
  binaryType = ''
  sent: unknown[] = []
  onopen: (() => void) | null = null
  onmessage: ((e: { data: unknown }) => void) | null = null
  onclose: (() => void) | null = null
  constructor(public url: string) {
    FakeSocket.made.push(this)
  }
  send(d: unknown) {
    this.sent.push(typeof d === 'string' ? JSON.parse(d) : d)
  }
  close() {
    if (this.readyState === 3) return
    this.readyState = 3
    this.onclose?.()
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  say(m: object) {
    this.onmessage?.({ data: JSON.stringify(m) })
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

function setUp(token: string | null = 'tok') {
  FakeSocket.made = []
  const mic = { feed: null as ((s: Float32Array, rate: number) => void) | null, closed: 0 }
  const r = cloudRecogniser({
    url: () => 'wss://sync.example/',
    token: () => token,
    client: () => 'web/1',
    WebSocket: FakeSocket as unknown as typeof WebSocket,
    microphone: async (feed) => {
      mic.feed = feed
      return () => void mic.closed++
    },
  })
  const heard = { partial: [] as string[], final: [] as string[], errors: [] as DictationError[] }
  const on = {
    partial: (t: string) => heard.partial.push(t),
    final: (t: string) => heard.final.push(t),
    error: (e: DictationError) => heard.errors.push(e),
  }
  return { r, mic, heard, on }
}

describe('dictation through Shiro Cloud', () => {
  it('sends the names and the sound at 16 kHz, and passes the words on', async () => {
    const { r, mic, heard, on } = setUp()
    expect(await r.ready('en')).toBe('ready')
    const starting = r.start({ lang: 'fr', terms: [{ text: 'Aelith', boost: 8 }], prompt: '' }, on)
    await tick()
    const ws = FakeSocket.made[0]!
    expect(ws.url).toBe('wss://sync.example/dictation')
    // Heard before the socket opened: kept for it.
    mic.feed!(new Float32Array(480).fill(0.5), 48000)
    ws.open()
    expect(ws.sent[0]).toEqual({
      t: 'hello',
      token: 'tok',
      lang: 'fr',
      terms: ['Aelith'],
      client: 'web/1',
    })
    expect((ws.sent[1] as ArrayBuffer).byteLength).toBe(160 * 2)
    ws.say({ t: 'ready' })
    const s = await starting
    ws.say({ t: 'words', text: 'Aeli', final: false })
    ws.say({ t: 'words', text: 'Aelith waited', final: true })
    expect(heard.partial).toEqual(['Aeli', ''])
    expect(heard.final).toEqual(['Aelith waited'])
    const stopping = s.stop()
    expect(mic.closed).toBe(1)
    expect(ws.sent.at(-1)).toEqual({ t: 'stop' })
    ws.say({ t: 'done', seconds: 1, credits: 10 })
    await stopping
    expect(ws.readyState).toBe(3)
    expect(heard.errors).toEqual([])
  })

  it('says why the server would not listen, and lets the microphone go', async () => {
    const { r, mic, on } = setUp()
    const starting = r.start({ lang: 'en', terms: [], prompt: '' }, on)
    await tick()
    FakeSocket.made[0]!.open()
    FakeSocket.made[0]!.say({ t: 'refused', reason: 'credits' })
    await expect(starting).rejects.toMatchObject({ reason: 'no-credits' })
    await tick()
    expect(mic.closed).toBe(1)
  })

  it('tells the writer when the connection drops while listening', async () => {
    const { r, heard, on } = setUp()
    const starting = r.start({ lang: 'en', terms: [], prompt: '' }, on)
    await tick()
    FakeSocket.made[0]!.open()
    FakeSocket.made[0]!.say({ t: 'ready' })
    await starting
    FakeSocket.made[0]!.close()
    expect(heard.errors).toEqual(['failed'])
  })

  it('is not ready signed out', async () => {
    const { r, on } = setUp(null)
    expect(await r.ready('en')).toBe('unavailable')
    await expect(r.start({ lang: 'en', terms: [], prompt: '' }, on)).rejects.toMatchObject({
      reason: 'signed-out',
    })
  })

  it('maps the server’s refusals to what the writer is told', () => {
    expect(refusalReason('auth')).toBe('signed-out')
    expect(refusalReason('plan')).toBe('no-credits')
    expect(refusalReason('credits')).toBe('no-credits')
    expect(refusalReason('off')).toBe('unavailable')
    expect(refusalReason('bad')).toBe('failed')
  })

  it('resamples chunk after chunk without losing the fraction between them', () => {
    const down = resampler()
    let n = 0
    for (let i = 0; i < 10; i++) n += down(new Float32Array(441), 44100).length
    expect(n).toBe(1600)
    expect(Array.from(resampler()(new Float32Array([1, -1, 0.5]), 16000))).toEqual([
      32767, -32767, 16384,
    ])
  })
})

describe('which recogniser a device dictates with', () => {
  const cloud = cloudRecogniser({ url: () => '', token: () => 't' })
  const native: NativeDictation = {
    kind: 'whisper',
    ready: async () => 'ready',
    start: async () => ({ stop: async () => {} }),
  }
  it('is its own when it has one, else Shiro Cloud’s, else none', () => {
    expect(recognisersFor({ native, model: () => null, cloud }).map((r) => r.kind)).toEqual([
      'whisper',
    ])
    expect(recognisersFor({ native: undefined, model: () => null, cloud })).toEqual([cloud])
    expect(recognisersFor({ native: undefined, model: () => null, cloud: null })).toEqual([])
  })

  it('tells the AI history of what the device’s own recogniser heard, live or from a recording', async () => {
    const heard: LocalDictation[] = []
    const [mine] = recognisersFor({
      native,
      model: () => 'ggml-small.bin',
      cloud,
      heard: (d) => heard.push(d),
    })
    const on = { partial: () => {}, final: () => {}, error: () => {} }
    const live = await mine!.start({ lang: 'en', terms: [], prompt: '' }, on)
    expect(heard).toEqual([])
    await live.stop()
    expect(heard).toMatchObject([{ kind: 'whisper', model: 'ggml-small.bin', status: 'ok' }])

    // A voice memo: three seconds of 16 kHz sound, written out after it was recorded.
    const memo = {
      lang: 'en' as const,
      model: 'ggml-small.bin',
      prompt: '',
      phrases: [],
      pcm: new Int16Array(48_000),
    }
    const writes: NativeDictation = { ...native, transcribe: async () => 'Mara at the harbour' }
    expect(await transcribeHere(writes, memo, (d) => heard.push(d))).toBe('Mara at the harbour')
    expect(heard[1]).toMatchObject({ kind: 'whisper', seconds: 3, status: 'ok' })
    // One that fails is said too, and still fails.
    const fails: NativeDictation = {
      ...native,
      transcribe: async () => {
        throw new DictationFailure('no-model')
      },
    }
    await expect(transcribeHere(fails, memo, (d) => heard.push(d))).rejects.toThrow()
    expect(heard[2]).toMatchObject({ status: 'failed' })
    // A device that cannot write out a recording says so, and nothing is recorded.
    await expect(transcribeHere(native, memo, (d) => heard.push(d))).rejects.toThrow()
    expect(heard).toHaveLength(3)
  })
})

describe('the Whisper model for this computer', () => {
  it('fits the memory', () => {
    expect(recommendedSpeechModel({ memory: 4 }).id).toBe('base')
    expect(recommendedSpeechModel({ memory: 16 }).id).toBe('small')
    expect(recommendedSpeechModel({ memory: 16, appleSilicon: true }).id).toBe('turbo')
  })
})

describe('why dictation did not start', () => {
  it('reads the reason from a failure, or from a shell’s error, else says it failed', () => {
    expect(failureReason(new DictationFailure('no-model'))).toBe('no-model')
    expect(failureReason(new DictationFailure('no-credits'))).toBe('no-credits')
    expect(failureReason(Object.assign(new Error('x'), { reason: 'denied' }))).toBe('denied')
    expect(failureReason(new Error('boom'))).toBe('failed')
    expect(failureReason(null)).toBe('failed')
  })
})
