/**
 * Plugins run apart from Shiro (a sandboxed iframe or worker) and talk to it only through
 * messages on one port. Both sides use this small RPC: a call carries a method and its params,
 * and gets back a value or an error.
 */
export interface Port {
  postMessage(message: unknown): void
  addEventListener(type: 'message', listener: (e: { data: unknown }) => void): void
  removeEventListener(type: 'message', listener: (e: { data: unknown }) => void): void
  start?(): void
}

export type Message =
  | { shiro: 1; kind: 'call'; id: number; method: string; params: unknown }
  | { shiro: 1; kind: 'result'; id: number; value?: unknown; error?: string }

const isMessage = (d: unknown): d is Message =>
  !!d && typeof d === 'object' && (d as { shiro?: unknown }).shiro === 1

export type Handler = (params: unknown) => unknown | Promise<unknown>

/** One side of the conversation: call the other side, and answer its calls with `handlers`. */
export function connect(port: Port, handlers: Record<string, Handler> = {}) {
  let next = 1
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>()
  const listener = async (e: { data: unknown }) => {
    const m = e.data
    if (!isMessage(m)) return
    if (m.kind === 'result') {
      const w = waiting.get(m.id)
      if (!w) return
      waiting.delete(m.id)
      if (m.error !== undefined) w.reject(new Error(m.error))
      else w.resolve(m.value)
      return
    }
    const h = Object.prototype.hasOwnProperty.call(handlers, m.method)
      ? handlers[m.method]
      : undefined
    try {
      if (!h) throw new Error(`Unknown method: ${m.method}`)
      port.postMessage({ shiro: 1, kind: 'result', id: m.id, value: await h(m.params) })
    } catch (err) {
      port.postMessage({ shiro: 1, kind: 'result', id: m.id, error: (err as Error).message })
    }
  }
  port.addEventListener('message', listener)
  port.start?.()
  return {
    call<T = unknown>(method: string, params?: unknown): Promise<T> {
      const id = next++
      return new Promise<T>((resolve, reject) => {
        waiting.set(id, { resolve: resolve as (v: unknown) => void, reject })
        port.postMessage({ shiro: 1, kind: 'call', id, method, params })
      })
    },
    /** Adds or replaces a handler after connecting. */
    handle(method: string, h: Handler) {
      handlers[method] = h
    },
    close() {
      port.removeEventListener('message', listener)
      for (const w of waiting.values()) w.reject(new Error('The plugin was stopped'))
      waiting.clear()
    },
  }
}
