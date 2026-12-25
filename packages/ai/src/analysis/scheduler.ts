/**
 * The queue of stale scopes (docs/analysis section 10.4): ordered the open scene first, then its
 * chapter, then the book in reading order; one job at a time with a local model, two with a key or
 * Cloud. Each job is checked against the policy before it starts (and by the job itself after the
 * model answers). A job that fails is tried again once at the next settle, then marked failed.
 */

export interface Job {
  scene: string
  /** The analyzers of one model call, by id. */
  analyzers: string[]
}

export type JobResult = 'ok' | 'failed' | 'skipped'

export interface SchedulerOptions {
  run(job: Job, signal: AbortSignal): Promise<JobResult>
  /** How many jobs may run at once now. */
  concurrency(): number
  /** Lower runs first. */
  priority(scene: string): number
  /** The policy allows this job now (Analysis setting, lease, offline). */
  allowed(job: Job): boolean
}

export interface SchedulerStatus {
  running: number
  waiting: number
  /** Scenes finished in this batch, and the batch's size, for "Reading 12 scenes · 3 of 12". */
  done: number
  total: number
  /** The batch's scenes in the order they came, each read, being read, or waiting. */
  scenes: { scene: string; state: 'done' | 'reading' | 'waiting' }[]
}

const keyOf = (j: Job) => `${j.scene}\u0000${[...j.analyzers].sort().join(',')}`

/** Tries per analyzer and scene: the second failure marks it failed until the writer asks again. */
export const MAX_TRIES = 2

export class Scheduler {
  private queue: Job[] = []
  private active = new Map<string, AbortController>()
  private batch = new Set<string>()
  private finished = new Set<string>()
  private tries = new Map<string, number>()
  private listeners = new Set<(s: SchedulerStatus) => void>()
  private stopped = false

  constructor(private readonly opts: SchedulerOptions) {}

  onChange(cb: (s: SchedulerStatus) => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  status(): SchedulerStatus {
    const sceneOf = (k: string) => k.split('\u0000')[0]!
    const reading = new Set([...this.active.keys()].map(sceneOf))
    const waiting = new Set(this.queue.map((j) => j.scene))
    const scenes = [...new Set([...this.batch].map(sceneOf))].map((scene) => ({
      scene,
      state: reading.has(scene)
        ? ('reading' as const)
        : waiting.has(scene)
          ? ('waiting' as const)
          : ('done' as const),
    }))
    return {
      running: this.active.size,
      waiting: this.queue.length,
      done: scenes.filter((x) => x.state === 'done').length,
      total: scenes.length,
      scenes,
    }
  }

  private tell() {
    const s = this.status()
    for (const cb of [...this.listeners]) cb(s)
  }

  /** Failed twice: left alone until `retry`. */
  failed(scene: string, analyzer: string): boolean {
    return (this.tries.get(`${scene}\u0000${analyzer}`) ?? 0) >= MAX_TRIES
  }

  /** The writer asked to read again: failures are forgotten. */
  retry(scene?: string): void {
    for (const k of [...this.tries.keys()])
      if (scene === undefined || k.startsWith(`${scene}\u0000`)) this.tries.delete(k)
  }

  enqueue(jobs: Job[]): void {
    if (this.stopped) return
    for (const j of jobs) {
      const analyzers = j.analyzers.filter((a) => !this.failed(j.scene, a))
      if (!analyzers.length) continue
      const job = { scene: j.scene, analyzers }
      const k = keyOf(job)
      if (this.active.has(k) || this.queue.some((q) => keyOf(q) === k)) continue
      this.queue.push(job)
      this.batch.add(k)
    }
    this.sort()
    this.tell()
    this.pump()
  }

  /** The open scene moved: the queue is ordered again. */
  sort(): void {
    this.queue.sort((a, b) => this.opts.priority(a.scene) - this.opts.priority(b.scene))
  }

  /**
   * Drops what waits for a scene (or everything), and stops what runs on it: nothing it was reading
   * is written. The scenes stay unread, so they are read at their next change, or on Read again.
   */
  cancel(scene?: string): void {
    this.queue = this.queue.filter((j) => scene !== undefined && j.scene !== scene)
    for (const [k, c] of this.active)
      if (scene === undefined || k.startsWith(`${scene}\u0000`)) c.abort()
    if (scene === undefined) {
      this.batch.clear()
      this.finished.clear()
    }
    this.tell()
  }

  /** The project closed: nothing more runs. */
  stop(): void {
    this.stopped = true
    this.cancel()
    this.listeners.clear()
  }

  /** Runs what may run now; call again when the policy, lease or network changes. */
  pump(): void {
    if (this.stopped) return
    while (this.active.size < Math.max(1, this.opts.concurrency())) {
      const i = this.queue.findIndex((j) => this.opts.allowed(j))
      if (i < 0) break
      const job = this.queue.splice(i, 1)[0]!
      const k = keyOf(job)
      const ctl = new AbortController()
      this.active.set(k, ctl)
      this.tell()
      void this.opts
        .run(job, ctl.signal)
        .catch((): JobResult => 'failed')
        .then((r) => {
          this.active.delete(k)
          if (r === 'failed' && !ctl.signal.aborted)
            for (const a of job.analyzers) {
              const t = `${job.scene}\u0000${a}`
              this.tries.set(t, (this.tries.get(t) ?? 0) + 1)
            }
          if (r !== 'failed')
            for (const a of job.analyzers) this.tries.delete(`${job.scene}\u0000${a}`)
          this.finished.add(k)
          if (!this.queue.length && !this.active.size) {
            this.batch.clear()
            this.finished.clear()
          }
          this.tell()
          this.pump()
        })
    }
  }

  /** Waits until nothing runs or waits that may run now (tests). */
  async idle(): Promise<void> {
    while (this.active.size || this.queue.some((j) => this.opts.allowed(j)))
      await new Promise((r) => setTimeout(r, 5))
  }
}
