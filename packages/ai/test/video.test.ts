import { describe, expect, it } from 'vitest'
import {
  AiError,
  clipPrompt,
  videoAdapter,
  videoCredits,
  type VideoAdapter,
  type VideoRequest,
} from '../src'

type Call = { url: string; method: string; body?: Record<string, unknown> }

function fakeFetch(routes: [RegExp, (n: number) => unknown, number?][]) {
  const calls: Call[] = []
  const seen = new Map<RegExp, number>()
  const f = (async (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    })
    const r = routes.find(([re]) => re.test(url))
    if (!r) return new Response('{}', { status: 404 })
    const n = seen.get(r[0]) ?? 0
    seen.set(r[0], n + 1)
    return Response.json(r[1](n), { status: r[2] ?? 200 })
  }) as unknown as typeof fetch
  return { f, calls }
}

const REQ = (model: string): VideoRequest => ({
  model,
  prompt: 'The tide comes in',
  image: 'data:image/png;base64,AAAA',
  seconds: 5,
  aspect: '16:9',
  seed: 3,
})
const wait = async () => {}

/** Starts a clip and checks it until it ends, as an older app does against Shiro Cloud. */
async function makeClip(
  a: VideoAdapter,
  r: VideoRequest,
  o: { signal?: AbortSignal; wait: () => Promise<void>; onWait?: (elapsed: number) => void },
): Promise<string> {
  const job = await a.start(r, o.signal)
  const began = Date.now()
  for (;;) {
    if (o.signal?.aborted) throw new AiError('Stopped', 'other')
    const c = await a.check(job, o.signal)
    if (c.state === 'done') return c.url
    if (c.state === 'failed') throw new AiError(c.message ?? 'The clip could not be made', 'other')
    o.onWait?.(Date.now() - began)
    await o.wait()
  }
}

describe('video clips', () => {
  it('runs a Replicate clip with the model’s own image field, and says why one failed', async () => {
    const r = fakeFetch([
      [/predictions$/, () => ({ urls: { get: 'https://api.replicate.com/p/1' } })],
      [
        /\/p\/1$/,
        (n) =>
          n < 1 ? { status: 'processing' } : { status: 'succeeded', output: 'https://r/c.mp4' },
      ],
    ])
    const rep = videoAdapter({ baseURL: 'https://api.replicate.com/v1', apiKey: 'k', fetch: r.f })
    const waits: number[] = []
    const url = await makeClip(rep, REQ('kwaivgi/kling-v2.1'), {
      wait,
      onWait: (ms) => waits.push(ms),
    })
    expect(url).toBe('https://r/c.mp4')
    expect(waits).toHaveLength(1)
    expect(r.calls[0]!.url).toBe(
      'https://api.replicate.com/v1/models/kwaivgi/kling-v2.1/predictions',
    )
    expect((r.calls[0]!.body!.input as Record<string, unknown>).start_image).toBeDefined()

    const bad = fakeFetch([
      [/predictions$/, () => ({ urls: { get: 'https://api.replicate.com/p/2' } })],
      [/\/p\/2$/, () => ({ status: 'failed', error: 'Image refused' })],
    ])
    const failing = videoAdapter({ baseURL: 'https://api.replicate.com/v1', fetch: bad.f })
    await expect(makeClip(failing, REQ('bytedance/seedance-1-lite'), { wait })).rejects.toThrow(
      'Image refused',
    )
    expect((bad.calls[0]!.body!.input as Record<string, unknown>).image).toBeDefined()

    const refused = fakeFetch([[/predictions$/, () => ({}), 401]])
    const e = await makeClip(
      videoAdapter({ baseURL: 'https://api.replicate.com/v1', fetch: refused.f }),
      REQ('kwaivgi/kling-v2.1'),
      { wait },
    ).catch((x: AiError) => x)
    expect((e as AiError).kind).toBe('auth')
  })

  it('prices clips in credits and writes the prompt for one', () => {
    expect(videoCredits('kwaivgi/kling-v2.1', 5)).toBe(250)
    expect(videoCredits('kwaivgi/kling-v2.1', 10)).toBe(500)
    // A model Shiro Cloud does not run costs nothing: it is never started.
    expect(videoCredits('kling/kling-v2.1-i2v', 5)).toBe(0)
    expect(clipPrompt('Port Laurent at dusk', '')).toContain('The picture: Port Laurent at dusk.')
  })
})
