import { explainError } from '@shiro/ai'
import { computed, ref } from 'vue'

export type SceneJobState = 'running' | 'paused' | 'stopped' | 'done' | 'failed'

/** A scene the job could not do, and why: the action's words, or one of the job's own codes. */
export interface SceneFailure {
  scene: string
  reason: string
}

export interface SceneJob {
  scenes: string[]
  /** How many are done. */
  done: number
  /** The scene being worked on, the first when several run at once; null between runs. */
  current: string | null
  state: SceneJobState
  /** Scenes that failed on their own: the job noted them and went on. A retry takes them last. */
  failed: SceneFailure[]
  /** Why the job stopped as failed: something every scene would have met alike. */
  reason: string | null
}

/**
 * What a step says of its scene: done (or nothing left to do there), `false` or `{ stop }` when
 * the whole job has to stop (no model, AI off, the keychain locked), `{ failed }` when this scene
 * alone could not be done (refused, too long, a scene changed under it) and the job goes on.
 */
export type StepResult = boolean | { failed: string } | { stop: string }

/** Why an action failed when every scene would fail the same way: the job stops on it. */
const EVERY = new Set(['off', 'noModel', 'locked', 'unconfirmed', 'needsVision'])
/**
 * A step's failure, for the job: the action's reason (`actions.run`'s error, or a code) stops the
 * job when it would come back on every scene (no model, AI off, a refused key, no funds, no
 * network), else it is noted against this scene alone.
 */
export function stepFailed(reason: string): StepResult {
  const every =
    EVERY.has(reason) || ['key', 'credit', 'model', 'network'].includes(explainError(reason).kind)
  return every ? { stop: reason } : { failed: reason }
}
/** This many scenes failing one after another stop the job: a cause the step cannot tell apart. */
const IN_A_ROW = 3

/**
 * How long a provider asked to wait before the next call, in ms, when its words say so ("Please
 * try again in 20s", "retry after 3"); null when they do not.
 */
export function retryAfter(reason: string): number | null {
  const m =
    /(?:retry[- ]after|try again in)\D{0,3}(\d+(?:\.\d+)?)\s*(ms|s(?:ec(?:onds?)?)?)?\b/i.exec(
      reason,
    )
  if (!m) return null
  const n = Number(m[1])
  return Math.round(m[2]?.toLowerCase() === 'ms' ? n : n * 1000)
}
/** A provider that limits the rate or is busy: the same call goes through a little later. */
const later = (reason: string) => ['rate', 'busy'].includes(explainError(reason).kind)

/** `ids` in the order of `order` (the book's), those it does not know after, as they were. */
export function inOrder(ids: string[], order: string[]): string[] {
  const want = new Set(ids)
  const known = order.filter((id) => want.has(id))
  const seen = new Set(known)
  return [...known, ...ids.filter((id) => !seen.has(id))]
}

/**
 * One piece of work on each scene of a list, in the background, with progress, Pause and Stop
 * (docs/start-with-ai, "Beats"): Next scenes drafts one scene after another; Fill the beats plans
 * three at a time. `step` does one scene and says how it went: a scene that fails on its own is
 * noted and the job goes on, ending done with its failures listed; a failure every scene would
 * meet stops it as failed. Paused, the scenes in flight are asked again on Resume, in the order
 * `order` gives at that moment (the book's, as the writer may have moved scenes meanwhile).
 */
export function useSceneJob(
  step: (scene: string, signal: AbortSignal) => Promise<StepResult>,
  opts: {
    parallel?: number
    order?: (ids: string[]) => string[]
    /**
     * A scene stopped by a rate limit or a busy provider goes back in the queue after these waits
     * in turn (the provider's own when it gives one), the rest one at a time, before it counts as
     * failed: three in flight on a low-tier key failed together and stopped the job.
     */
    backoff?: number[]
    /** Pause lets the steps in flight finish and keeps what they did; pressed again, it aborts. */
    finish?: boolean
  } = {},
) {
  const job = ref<SceneJob | null>(null)
  const running = ref<string[]>([])
  let finished = new Set<string>()
  let control: 'pause' | 'stop' | null = null
  let abort: AbortController | null = null
  /** The scenes still to do in the run going on. */
  let queue: string[] = []
  /** Scenes the last job could not do: a new start takes them after the others. */
  let lastly = new Set<string>()
  /** Pause pressed with steps still in flight, which finish first (`finish`). */
  const pausing = ref(false)
  /** Waits before a scene goes back in the queue: pausing or stopping ends them at once. */
  const naps = new Set<() => void>()
  const nap = (ms: number) =>
    new Promise<void>((res) => {
      const done = () => (clearTimeout(t), naps.delete(done), res())
      const t = setTimeout(done, ms)
      naps.add(done)
    })
  const wake = () => [...naps].forEach((f) => f())

  const stopped = (signal: AbortSignal) =>
    new Promise<false>((res) => {
      if (signal.aborted) res(false)
      else signal.addEventListener('abort', () => res(false), { once: true })
    })
  const set = (patch: Partial<SceneJob>) => {
    if (job.value) job.value = { ...job.value, ...patch }
  }

  async function loop() {
    const j = job.value
    if (!j) return
    control = null
    abort = new AbortController()
    const signal = abort.signal
    const failedHere = new Set(j.failed.map((f) => f.scene))
    let rest = j.scenes.filter((id) => !finished.has(id) && !failedHere.has(id))
    if (opts.order) rest = opts.order(rest)
    rest = [...rest.filter((id) => !lastly.has(id)), ...rest.filter((id) => lastly.has(id))]
    queue = [...rest]
    const todo = new Set(rest)
    set({
      state: 'running',
      reason: null,
      scenes: [...j.scenes.filter((id) => !todo.has(id)), ...rest],
    })
    let fatal: string | null | undefined
    let row = 0
    /** A provider limited the rate: one at a time from then on. */
    let one = false
    let active = 0
    const tries = new Map<string, number>()
    const worker = async () => {
      active++
      try {
        await work()
      } finally {
        active--
      }
    }
    const work = async () => {
      while (queue.length && !control && fatal === undefined && !(one && active > 1)) {
        const id = queue.shift()!
        running.value = [...running.value, id]
        set({ current: running.value[0] ?? null })
        // Paused or stopped, the job lets go at once, even of a step still waiting on a call.
        const r: StepResult = await Promise.race([
          step(id, signal).catch((e: unknown) => stepFailed((e as Error)?.message || 'failed')),
          stopped(signal),
        ])
        running.value = running.value.filter((x) => x !== id)
        set({ current: running.value[0] ?? null })
        // Paused to let the steps in flight finish: what they did counts.
        if (control === 'stop' || (control && !opts.finish)) return
        if (control && (r === false || (typeof r === 'object' && 'stop' in r))) return
        if (typeof r === 'object' && 'failed' in r && later(r.failed)) {
          // Pausing, it stays to do rather than failed.
          if (control) return
          const n = tries.get(id) ?? 0
          const wait = opts.backoff?.[n]
          if (wait !== undefined) {
            tries.set(id, n + 1)
            one = true
            await nap(retryAfter(r.failed) ?? wait)
            // Paused meanwhile, it is still to do: Resume takes it with the others.
            if (!control) queue.unshift(id)
            continue
          }
        }
        if (r === false || (typeof r === 'object' && 'stop' in r)) {
          if (fatal === undefined) fatal = r === false ? null : r.stop
          return
        }
        if (typeof r === 'object') {
          set({ failed: [...(job.value?.failed ?? []), { scene: id, reason: r.failed }] })
          // Failing one after another, whatever it says, is not one scene's trouble.
          if (++row >= IN_A_ROW && fatal === undefined) fatal = r.failed
          continue
        }
        row = 0
        finished.add(id)
        set({ done: finished.size })
      }
    }
    await Promise.all(Array.from({ length: Math.max(1, opts.parallel ?? 1) }, worker))
    pausing.value = false
    set({
      current: null,
      ...(fatal !== undefined && !control ? { reason: fatal } : {}),
      state:
        control === 'pause'
          ? 'paused'
          : control === 'stop'
            ? 'stopped'
            : fatal !== undefined
              ? 'failed'
              : 'done',
    })
  }

  /** Starts on these scenes, in order; those the last job could not do come last. */
  async function start(scenes: string[]) {
    if (!scenes.length) return
    lastly = new Set(job.value?.failed.map((f) => f.scene) ?? [])
    finished = new Set()
    job.value = { scenes, done: 0, current: null, state: 'running', failed: [], reason: null }
    await loop()
  }
  /** A job on these scenes that waits, paused, for Resume: one the app closed on, set up again. */
  function hold(scenes: string[]) {
    if (!scenes.length || job.value?.state === 'running') return
    lastly = new Set()
    finished = new Set()
    job.value = { scenes, done: 0, current: null, state: 'paused', failed: [], reason: null }
  }
  function pause() {
    wake()
    // Calls on their way are paid for: they finish, and Resume does not ask them again. Pressed
    // again, or on a job that does not wait, the pause is at once.
    if (opts.finish && !pausing.value && running.value.length && job.value?.state === 'running') {
      control = 'pause'
      pausing.value = true
      return
    }
    control = 'pause'
    abort?.abort()
  }
  function resume() {
    if (job.value?.state === 'paused') void loop()
  }
  function stop() {
    control = 'stop'
    wake()
    abort?.abort()
    if (job.value && job.value.state !== 'running') set({ state: 'stopped' })
  }
  function close() {
    if (job.value?.state !== 'running') job.value = null
  }
  /** Stops and forgets the job: the project closed. */
  function reset() {
    stop()
    job.value = null
    lastly = new Set()
  }

  /**
   * More scenes for the job while it runs or waits paused: ones the writer or the chat added. They
   * come after the ones it already has.
   */
  function add(scenes: string[]) {
    const j = job.value
    if (!j || (j.state !== 'running' && j.state !== 'paused')) return
    const more = scenes.filter((id) => !j.scenes.includes(id))
    if (!more.length) return
    set({ scenes: [...j.scenes, ...more] })
    if (j.state === 'running') queue.push(...more)
  }

  const busyScenes = computed(() => (job.value?.state === 'running' ? running.value : []))

  return { job, start, hold, pause, resume, stop, close, reset, add, busyScenes, pausing }
}
