/**
 * Requests to a worker, each answered once with `{ id, result }` or `{ id, error }`: how the
 * spellchecker and the thesaurus talk to their workers.
 */
export class WorkerCalls<Req extends object> {
  private next = 0
  private stopped = false
  private waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

  constructor(private worker: Worker) {
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const w = this.waiting.get(e.data.id)
      this.waiting.delete(e.data.id)
      if (e.data.error) w?.reject(new Error(e.data.error))
      else w?.resolve(e.data.result)
    }
  }

  send<T = unknown>(req: Req): Promise<T> {
    const id = this.next++
    return new Promise<T>((resolve, reject) => {
      if (this.stopped) return reject(new Error('The worker was stopped'))
      this.waiting.set(id, { resolve: resolve as (v: unknown) => void, reject })
      this.worker.postMessage({ ...req, id })
    })
  }

  dispose() {
    this.stopped = true
    this.worker.terminate()
    for (const w of this.waiting.values()) w.reject(new Error('The worker was stopped'))
    this.waiting.clear()
  }
}
