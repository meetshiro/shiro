import { CREDIT_USD } from '@shiro/core'
import { AiError } from './types'

/**
 * Clips from before the five picks (media/spec.ts `MEDIA_PICKS`): a 5 or 10 second clip from a
 * still, which Shiro Cloud still makes for apps from then, on its own Replicate account. A clip
 * is a job: started, then checked until it ends. Today's app makes shorts with `media/run.ts`.
 */

export type VideoAspect = '16:9' | '9:16' | '1:1'
export type ClipSeconds = 5 | 10

export interface VideoModel {
  id: string
  name: string
  /** US dollars per second of video at list price. */
  perSecond: number
  /** The input field that takes the image, which Replicate names per model. */
  imageField: string
}

/** The models Shiro Cloud runs clips on, at Replicate's list prices. */
export const CLOUD_VIDEO_MODELS: VideoModel[] = [
  { id: 'kwaivgi/kling-v2.1', name: 'Kling 2.1', perSecond: 0.05, imageField: 'start_image' },
  {
    id: 'bytedance/seedance-1-lite',
    name: 'Seedance 1 lite',
    perSecond: 0.036,
    imageField: 'image',
  },
]

/** Credits for one clip on Cloud, rounded up. */
export function videoCredits(id: string, seconds: ClipSeconds): number {
  const m = CLOUD_VIDEO_MODELS.find((x) => x.id === id)
  return m ? Math.ceil((m.perSecond * seconds) / CREDIT_USD) : 0
}

export interface VideoRequest {
  model: string
  /** How the picture moves: camera, action, mood. */
  prompt: string
  /** The still the clip starts from, as a data URL or an https URL. */
  image: string
  seconds: ClipSeconds
  aspect: VideoAspect
  seed: number
}

/** A started clip. `job` is the provider's own handle, opaque to the app. */
export interface VideoJob {
  job: string
}

export type VideoCheck =
  { state: 'running' } | { state: 'done'; url: string } | { state: 'failed'; message?: string }

export interface VideoAdapter {
  start(r: VideoRequest, signal?: AbortSignal): Promise<VideoJob>
  check(job: VideoJob, signal?: AbortSignal): Promise<VideoCheck>
}

/** Replicate's address and Shiro's key there. */
export interface VideoConnection {
  baseURL: string
  apiKey?: string
  fetch?: typeof fetch
}

/** Clips on Replicate: a prediction per clip, read back by its own address. */
export function videoAdapter(c: VideoConnection): VideoAdapter {
  const doFetch = c.fetch ?? fetch
  const base = c.baseURL.replace(/\/+$/, '')

  async function call<T>(url: string, json?: unknown, signal?: AbortSignal): Promise<T> {
    const res = await doFetch(url, {
      method: json !== undefined ? 'POST' : 'GET',
      headers: {
        ...(c.apiKey ? { authorization: `Bearer ${c.apiKey}` } : {}),
        ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
      ...(signal ? { signal } : {}),
    })
    if (!res.ok) {
      const msg = `${res.status} ${res.statusText}`
      if (res.status === 401 || res.status === 403) throw new AiError(msg, 'auth')
      if (res.status === 429) throw new AiError(msg, 'rate')
      throw new AiError(msg, 'other')
    }
    return (await res.json()) as T
  }

  return {
    async start(r, signal) {
      const m = CLOUD_VIDEO_MODELS.find((x) => x.id === r.model)
      const p = await call<{ urls: { get: string } }>(
        `${base}/models/${r.model}/predictions`,
        {
          input: {
            prompt: r.prompt,
            [m?.imageField ?? 'image']: r.image,
            duration: r.seconds,
            aspect_ratio: r.aspect,
            seed: r.seed,
          },
        },
        signal,
      )
      return { job: p.urls.get }
    },
    async check(j, signal) {
      const p = await call<{ status: string; output?: string | string[]; error?: string }>(
        j.job,
        undefined,
        signal,
      )
      if (p.status === 'failed' || p.status === 'canceled')
        return { state: 'failed', ...(p.error ? { message: p.error } : {}) }
      if (p.status !== 'succeeded') return { state: 'running' }
      const url = Array.isArray(p.output) ? p.output[0] : p.output
      return url ? { state: 'done', url } : { state: 'failed' }
    },
  }
}

/** The prompt for a clip: how the still should move, in English for the models. */
export function clipPrompt(caption: string, motion: string): string {
  const m = motion.trim() || 'Slow cinematic push in, gentle movement, the scene comes alive.'
  return `${m} ${caption.trim() ? `The picture: ${caption.trim()}.` : ''}`.trim()
}
