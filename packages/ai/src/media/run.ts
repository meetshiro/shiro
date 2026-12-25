import { AiError, paymentError } from '../types'
import {
  falModelId,
  guessFalModel,
  guessModel,
  guessSirayModel,
  replicateModelId,
  sirayModelId,
  type FalModelInfo,
  type ReplicateModelInfo,
} from './schema'
import { buildInput, endpointOf, type MediaAsk, type MediaKind, type MediaModel } from './spec'

/**
 * Running a model: with the writer's Replicate or fal key, or on Shiro Cloud, which runs the picks
 * on its own Replicate account. An image and a short are both jobs: started, then checked until
 * they end.
 */

/** A started run. `job` is opaque to the app. */
export interface MediaJob {
  job: string
}

export type MediaCheck =
  { state: 'running' } | { state: 'done'; urls: string[] } | { state: 'failed'; message?: string }

export interface MediaRunner {
  start(m: MediaModel, a: MediaAsk, signal?: AbortSignal): Promise<MediaJob>
  check(job: MediaJob, signal?: AbortSignal): Promise<MediaCheck>
}

export interface MediaConnection {
  baseURL: string
  apiKey?: string
  /** How the key is sent: `Bearer` (Replicate, Cloud) or fal's `Key`. */
  scheme?: 'Bearer' | 'Key'
  fetch?: typeof fetch
  headers?: Record<string, string>
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

async function call<T>(
  c: MediaConnection,
  url: string,
  init: { json?: unknown; body?: BodyInit; signal?: AbortSignal; method?: string } = {},
): Promise<T> {
  const res = await (c.fetch ?? fetch)(url, {
    method: init.method ?? (init.json !== undefined || init.body ? 'POST' : 'GET'),
    headers: {
      ...(c.apiKey ? { authorization: `${c.scheme ?? 'Bearer'} ${c.apiKey}` } : {}),
      ...(init.json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...c.headers,
    },
    ...(init.json !== undefined ? { body: JSON.stringify(init.json) } : {}),
    ...(init.body ? { body: init.body } : {}),
    ...(init.signal ? { signal: init.signal } : {}),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: { code?: string; type?: string; message?: string }
      detail?: string
    }
    const msg = body.detail ?? body.error?.message ?? `${res.status} ${res.statusText}`
    if (res.status === 401 || res.status === 403) throw new AiError(msg, 'auth')
    if (res.status === 402) throw paymentError(msg, body.error)
    if (res.status === 429) throw new AiError(msg, 'rate')
    throw new AiError(msg, 'other')
  }
  return (await res.json()) as T
}

/** The links in a prediction's output: a link, a list of them, or objects that hold one. */
export function outputUrls(out: unknown): string[] {
  if (typeof out === 'string') return /^https?:|^data:/.test(out) ? [out] : []
  if (Array.isArray(out)) return out.flatMap(outputUrls)
  if (out && typeof out === 'object') {
    const o = out as Record<string, unknown>
    if (typeof o.url === 'string') return [o.url]
    return Object.values(o).flatMap(outputUrls)
  }
  return []
}

/** Data URLs above this go through Replicate's files API; smaller ones go inline. */
const INLINE_MAX = 256_000

function dataToBlob(url: string): Blob {
  const [head, b64] = url.split(',', 2)
  const mime = /data:([^;]+)/.exec(head ?? '')?.[1] ?? 'application/octet-stream'
  const bin = atob(b64 ?? '')
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

interface Prediction {
  id: string
  status: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled'
  output?: unknown
  error?: string | null
}

/** The writer's own Replicate account, or Shiro's on the server. */
export function replicateMedia(c: MediaConnection): MediaRunner {
  const base = c.baseURL.replace(/\/+$/, '')

  async function upload(url: string, signal?: AbortSignal): Promise<string> {
    if (url.length <= INLINE_MAX) return url
    const form = new FormData()
    const blob = dataToBlob(url)
    form.append('content', blob, `picture.${blob.type.split('/')[1] ?? 'png'}`)
    const f = await call<{ urls: { get: string } }>(c, `${base}/files`, {
      body: form,
      ...(signal ? { signal } : {}),
    })
    return f.urls.get
  }

  async function files(v: unknown, signal?: AbortSignal): Promise<unknown> {
    if (typeof v === 'string' && v.startsWith('data:')) return upload(v, signal)
    if (Array.isArray(v)) return Promise.all(v.map((x) => files(x, signal)))
    return v
  }

  return {
    async start(m, a, signal) {
      const raw = buildInput(m, a)
      const input: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(raw)) input[k] = await files(v, signal)
      const p = await call<Prediction>(
        c,
        m.version ? `${base}/predictions` : `${base}/models/${m.id}/predictions`,
        {
          json: m.version ? { version: m.version, input } : { input },
          ...(signal ? { signal } : {}),
        },
      )
      return { job: p.id }
    },
    async check(job, signal) {
      const p = await call<Prediction>(
        c,
        `${base}/predictions/${encodeURIComponent(job.job)}`,
        signal ? { signal } : {},
      )
      if (p.status === 'succeeded') {
        const urls = outputUrls(p.output)
        return urls.length
          ? { state: 'done', urls }
          : { state: 'failed', message: 'Nothing came back' }
      }
      if (p.status === 'failed' || p.status === 'canceled')
        return { state: 'failed', ...(p.error ? { message: p.error } : {}) }
      return { state: 'running' }
    },
  }
}

/**
 * The writer's own fal account: its queue (`queue.fal.run`). Each mode of a model is its own
 * endpoint, so the run goes to the one its pictures call for. Pictures go inline as data URLs.
 */
export function falMedia(c: MediaConnection): MediaRunner {
  const base = c.baseURL.replace(/\/+$/, '')
  const key = { ...c, scheme: 'Key' as const }
  return {
    async start(m, a, signal) {
      const r = await call<{ request_id: string; status_url: string; response_url: string }>(
        key,
        `${base}/${endpointOf(m, a)}`,
        { json: buildInput(m, a), ...(signal ? { signal } : {}) },
      )
      return { job: JSON.stringify([r.status_url, r.response_url]) }
    },
    async check(job, signal) {
      const [status, response] = JSON.parse(job.job) as [string, string]
      const st = await call<{ status: string; error?: string }>(
        key,
        status,
        signal ? { signal } : {},
      )
      if (st.status === 'FAILED' || st.status === 'ERROR')
        return { state: 'failed', ...(st.error ? { message: st.error } : {}) }
      if (st.status !== 'COMPLETED') return { state: 'running' }
      // A run that failed still completes: its response then says why.
      const res = await (c.fetch ?? fetch)(response, {
        headers: { ...(c.apiKey ? { authorization: `Key ${c.apiKey}` } : {}), ...c.headers },
        ...(signal ? { signal } : {}),
      })
      const body = (await res.json().catch(() => ({}))) as { detail?: unknown }
      if (!res.ok) {
        const d = body.detail
        const message =
          typeof d === 'string'
            ? d
            : Array.isArray(d) && typeof d[0]?.msg === 'string'
              ? (d[0].msg as string)
              : `${res.status} ${res.statusText}`
        return { state: 'failed', message }
      }
      const urls = outputUrls(body)
      return urls.length
        ? { state: 'done', urls }
        : { state: 'failed', message: 'Nothing came back' }
    },
  }
}

interface SirayTask {
  code?: string
  message?: string
  data?: {
    task_id?: string
    status?: string
    outputs?: string[]
    fail_reason?: string
  }
}

/**
 * The writer's own Siray account. Images go to its async images API and shorts to its video API;
 * both answer with a task checked until it ends. Each mode of a model is a model of its own
 * (`routes`), named in the request's `model`. Pictures go inline as data URLs.
 */
export function sirayMedia(c: MediaConnection): MediaRunner {
  const base = c.baseURL.replace(/\/+$/, '')
  const path = (kind: MediaKind) =>
    kind === 'video' ? 'video/generations' : 'images/generations/async'
  return {
    async start(m, a, signal) {
      const r = await call<SirayTask>(c, `${base}/${path(m.kind)}`, {
        json: { model: endpointOf(m, a), ...buildInput(m, a) },
        ...(signal ? { signal } : {}),
      })
      const id = r.data?.task_id
      if (!id) throw new AiError(r.message || 'Siray did not start the run', 'other')
      return { job: JSON.stringify([m.kind, id]) }
    },
    async check(job, signal) {
      const [kind, id] = JSON.parse(job.job) as [MediaKind, string]
      const r = await call<SirayTask>(
        c,
        `${base}/${path(kind)}/${encodeURIComponent(id)}`,
        signal ? { signal } : {},
      )
      const st = (r.data?.status ?? '').toUpperCase()
      if (st === 'SUCCESS') {
        const urls = outputUrls(r.data?.outputs)
        return urls.length
          ? { state: 'done', urls }
          : { state: 'failed', message: 'Nothing came back' }
      }
      if (st === 'FAILURE' || st === 'FAILED')
        return { state: 'failed', ...(r.data?.fail_reason ? { message: r.data.fail_reason } : {}) }
      return { state: 'running' }
    },
  }
}

/** Shiro Cloud: the server checks the model is a pick and takes the credits. */
export function cloudMedia(c: MediaConnection): MediaRunner {
  const base = c.baseURL.replace(/\/+$/, '')
  return {
    start: (m, a, signal) =>
      call<MediaJob>(c, `${base}/media`, {
        json: { ...a, model: m.id },
        ...(signal ? { signal } : {}),
      }),
    check: (j, signal) =>
      call<MediaCheck>(c, `${base}/media/${encodeURIComponent(j.job)}`, signal ? { signal } : {}),
  }
}

/** Starts a run and checks it until it ends; `onWait` hears each check, for a progress line. */
export async function runMedia(
  r: MediaRunner,
  m: MediaModel,
  a: MediaAsk,
  o: {
    signal?: AbortSignal
    wait?: (ms: number) => Promise<void>
    timeout?: number
    onWait?: (elapsed: number) => void
  } = {},
): Promise<string[]> {
  const job = await r.start(m, a, o.signal)
  const began = Date.now()
  const until = began + (o.timeout ?? (m.kind === 'video' ? 900_000 : 300_000))
  for (let delay = m.kind === 'video' ? 2000 : 800; ; delay = Math.min(delay * 1.5, 8000)) {
    if (o.signal?.aborted) throw new AiError('Stopped', 'other')
    const c = await r.check(job, o.signal)
    if (c.state === 'done') return c.urls
    if (c.state === 'failed')
      throw new AiError(
        c.message ?? `The ${m.kind === 'video' ? 'short' : 'image'} could not be made`,
        'other',
      )
    if (Date.now() > until) throw new AiError('It took too long', 'network')
    o.onWait?.(Date.now() - began)
    await (o.wait ?? sleep)(delay)
  }
}

/** Reads a model from Replicate with the writer's key and guesses its spec. */
export async function readReplicateModel(
  c: MediaConnection,
  text: string,
  kind?: MediaKind,
): Promise<MediaModel> {
  const id = replicateModelId(text)
  if (!id) throw new AiError('Give the model as owner/name or its replicate.com link', 'other')
  const base = c.baseURL.replace(/\/+$/, '')
  const info = await call<ReplicateModelInfo>(c, `${base}/models/${id}`)
  if (!info.latest_version?.openapi_schema)
    throw new AiError('This model has no version that can run yet', 'other')
  return guessModel(info, kind)
}

/** Reads a fal endpoint, with its schema, and guesses its spec. `baseURL` is fal's API. */
export async function readFalModel(
  c: MediaConnection,
  text: string,
  kind?: MediaKind,
): Promise<MediaModel> {
  const id = falModelId(text)
  if (!id) throw new AiError('Give the model as its fal endpoint or its fal.ai link', 'other')
  const base = c.baseURL.replace(/\/+$/, '')
  const r = await call<{ models?: FalModelInfo[] }>(
    { ...c, scheme: 'Key' },
    `${base}/models?endpoint_id=${encodeURIComponent(id)}&expand=openapi-3.0`,
  )
  const info = r.models?.find((m) => m.endpoint_id === id)
  if (!info?.openapi) throw new AiError('fal has no model at that address', 'other')
  return guessFalModel(info, kind)
}

/** Where Siray publishes each model's spec, public and without a key. */
export const SIRAY_SPECS = 'https://docs.siray.ai/api-reference/openapi-spec'

/** Reads a Siray model's spec and guesses its spec. `baseURL` is where the specs are. */
export async function readSirayModel(
  c: MediaConnection,
  text: string,
  kind?: MediaKind,
): Promise<MediaModel> {
  const id = sirayModelId(text)
  if (!id) throw new AiError('Give the model as owner/name or its console.siray.ai link', 'other')
  const base = c.baseURL.replace(/\/+$/, '')
  const res = await (c.fetch ?? fetch)(`${base}/${encodeURIComponent(id.split('/')[1]!)}.json`)
  if (!res.ok) throw new AiError('Siray has no model by that name', 'other')
  const spec = (await res.json()) as Parameters<typeof guessSirayModel>[0]
  return guessSirayModel(spec, id, kind)
}
