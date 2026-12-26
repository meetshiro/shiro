import { describe, expect, it, vi } from 'vitest'
import { localServer } from '../src/stores/localServer'

describe('local server reservations', () => {
  it('shares a load across 32 readers and waits for the last stream before changing models', async () => {
    const start = vi.fn(async (_file: string) => {})
    const server = localServer(start)
    const readers = await Promise.all(Array.from({ length: 32 }, () => server.acquire('a')))
    const next = server.acquire('b')
    const last = server.acquire('a')
    for (const release of readers.slice(1)) release()
    await Promise.resolve()
    expect(start.mock.calls).toEqual([['a']])
    readers[0]!()
    const release = await next
    expect(start.mock.calls).toEqual([['a'], ['b']])
    release()
    ;(await last)()
    expect(start.mock.calls).toEqual([['a'], ['b'], ['a']])
    expect(server.busy.value).toBe(false)
  })

  it('skips cancelled work and never strands the next reader behind a failed load', async () => {
    const start = vi.fn(async (file: string) => {
      if (file === 'bad') throw new Error('load failed')
    })
    const server = localServer(start)
    const release = await server.acquire('a')
    const abort = new AbortController()
    const waiting = server.acquire('cancelled', abort.signal)
    abort.abort()
    await expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
    const bad = server.acquire('bad')
    const retry = server.acquire('b')
    release()
    await expect(bad).rejects.toThrow('load failed')
    ;(await retry)()
    expect(start.mock.calls).toEqual([['a'], ['bad'], ['b']])
    expect(server.busy.value).toBe(false)
  })
})
