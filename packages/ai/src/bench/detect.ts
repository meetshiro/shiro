/**
 * AI detection: an outside detector reads each chapter and continuation and says how much of it
 * looks machine-written. Lower is better for a writer who doesn't want their book flagged. The
 * authors' own passages go through the same detector, so its false alarms are on the record too.
 * Node only (`cli.ts`, `bench detect`); never bundled into an app.
 */

export interface Detection {
  /** Share of the text the detector calls AI-written, 0 to 1. */
  ai: number
  /** Share it calls AI-assisted, 0 to 1. */
  assisted: number
  /** Share it calls human, 0 to 1. */
  human: number
  /** The detector's own short verdict, as it gives it (Pangram: AI, Human or Mixed). */
  label: string
  /** The detector model's version, so a change of model shows in the results. */
  version: string
}

export interface Detector {
  /** `pangram`, and the model when it isn't the default: `pangram:pangram-4`. */
  id: string
  detect(text: string, signal?: AbortSignal): Promise<Detection>
}

/** What a model's page counts as in the report: written or assisted, 0 to 100. */
export const flaggedShare = (d: Detection) => Math.min(1, d.ai + d.assisted) * 100

type Fetch = typeof fetch

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((done, fail) => {
    const t = setTimeout(done, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(t)
      fail(new Error('aborted'))
    })
  })

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/**
 * Pangram (docs.pangram.com): post the text as a task, then poll it until it is done. Its
 * independent results are the best of the detectors with an API (fewest false alarms on human
 * text), which is what a benchmark needs.
 */
export function pangram(
  key: string,
  opts: { model?: string; base?: string; fetch?: Fetch; pollMs?: number; tries?: number } = {},
): Detector {
  const base = opts.base ?? 'https://text.external-api.pangram.com'
  const model = opts.model ?? 'pangram-4'
  const get = opts.fetch ?? fetch
  const headers = { 'x-api-key': key, 'content-type': 'application/json' }
  const pollMs = opts.pollMs ?? 1500
  const tries = opts.tries ?? 200
  const call = async (path: string, init: RequestInit, signal?: AbortSignal) => {
    for (let attempt = 0; ; attempt++) {
      const res = await get(`${base}${path}`, { ...init, headers, ...(signal ? { signal } : {}) })
      // Busy or rate-limited: wait and try again, a few times.
      if ((res.status === 429 || res.status === 503) && attempt < 5) {
        await sleep(2000 * 2 ** attempt, signal)
        continue
      }
      if (!res.ok) throw new Error(`Pangram ${res.status}: ${(await res.text()).slice(0, 200)}`)
      return (await res.json()) as Record<string, unknown>
    }
  }
  return {
    id: model === 'pangram-4' ? 'pangram' : `pangram:${model}`,
    async detect(text, signal) {
      const task = await call(
        '/task',
        { method: 'POST', body: JSON.stringify({ text, model }) },
        signal,
      )
      const id = task.task_id
      if (typeof id !== 'string') throw new Error('Pangram gave no task id')
      for (let i = 0; i < tries; i++) {
        await sleep(pollMs, signal)
        const r = await call(`/task/${encodeURIComponent(id)}`, { method: 'GET' }, signal)
        if (r.stage === 'STAGE_FAILED')
          throw new Error(`Pangram: ${String(r.headline ?? 'failed')}`)
        if (r.stage !== 'STAGE_SUCCESS') continue
        return {
          ai: num(r.fraction_ai),
          assisted: num(r.fraction_ai_assisted),
          human: num(r.fraction_human),
          label: String(r.prediction_short ?? r.headline ?? ''),
          version: String(r.version ?? ''),
        }
      }
      throw new Error('Pangram took too long')
    },
  }
}

/** A detector by name, its key from `SHIRO_BENCH_KEY_<NAME>` or the service's usual variable. */
export function detectorFrom(spec: string, env: Record<string, string | undefined>): Detector {
  const [name, model] = spec.split(':')
  if (name === 'pangram') {
    const key = env.SHIRO_BENCH_KEY_PANGRAM ?? env.PANGRAM_API_KEY
    if (!key) throw new Error('No Pangram key: run `pnpm --filter @shiro/ai bench key pangram`.')
    return pangram(key, model ? { model } : {})
  }
  throw new Error(`"${spec}": the detectors are pangram`)
}
