import { ref } from 'vue'

/**
 * One llama-server can serve several readers of the same model. Switching files ends
 * the old process, so reserve it through the last token, including early iterator return.
 * Consecutive readers share startup. Once a switch queues, later calls wait their turn.
 */
export function localServer<T = string>(
  start: (file: T) => Promise<void>,
  canShare: (active: T, next: T) => boolean = Object.is,
) {
  const busy = ref(false)
  let tail: ReturnType<typeof group> | undefined

  function group(file: T, previous?: Promise<void>) {
    let finish!: () => void
    const done = new Promise<void>((resolve) => (finish = resolve))
    let readers = 0
    let settled = false
    function drain() {
      if (!settled || readers) return
      if (tail?.done === done) {
        tail = undefined
        busy.value = false
      }
      finish()
    }
    const ready = Promise.resolve(previous)
      .then(() => (readers ? start(file) : undefined))
      .finally(() => {
        settled = true
        drain()
      })
    return {
      file,
      done,
      async acquire(signal?: AbortSignal) {
        readers++
        const release = () => {
          readers--
          drain()
        }
        let abort: (() => void) | undefined
        try {
          if (signal) {
            const stopped = new Promise<never>((_, reject) => {
              abort = () => reject(signal.reason ?? new DOMException('Stopped', 'AbortError'))
              signal.addEventListener('abort', abort, { once: true })
            })
            await Promise.race([ready, stopped])
            signal.throwIfAborted()
          } else await ready
          return release
        } catch (e) {
          release()
          throw e
        } finally {
          if (abort) signal?.removeEventListener('abort', abort)
        }
      },
    }
  }

  async function acquire(file: T, signal?: AbortSignal) {
    signal?.throwIfAborted()
    if (!tail || !canShare(tail.file, file)) tail = group(file, tail?.done)
    busy.value = true
    return tail.acquire(signal)
  }
  return { acquire, busy }
}
