import { effectScope } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import type { Download, LocalModels } from '../src/backend/types'
import { localDownloads } from '../src/stores/localDownloads'

afterEach(() => {
  vi.useRealTimers()
})

it('polls for three simulated hours without accumulating timers or replacing unchanged rows', async () => {
  vi.useFakeTimers()
  let calls = 0
  const d: Download = { file: 'test.gguf', state: 'running', done: 63, total: 100 }
  const local = {
    async downloads() {
      calls++
      return [{ ...d }]
    },
  } as LocalModels
  const scope = effectScope()
  const refresh = vi.fn(async () => {})
  const store = scope.run(() => localDownloads(local, refresh))!
  await store.refreshDownloads()
  const initial = store.downloads.value
  for (let hour = 0; hour < 3; hour++) {
    await vi.advanceTimersByTimeAsync(3600_000)
    expect(vi.getTimerCount()).toBe(1)
    expect(store.downloads.value).toBe(initial)
  }
  expect(calls).toBe(10801)
  expect(refresh).not.toHaveBeenCalled()
  d.done = 64
  await vi.advanceTimersByTimeAsync(1000)
  expect(store.downloads.value[0]?.done).toBe(64)
  scope.stop()
  expect(vi.getTimerCount()).toBe(0)
})

it('ignores late progress arriving after the view has been disposed', async () => {
  vi.useFakeTimers()
  let resolve!: (downloads: Download[]) => void
  const pending = new Promise<Download[]>((done) => {
    resolve = done
  })
  const scope = effectScope()
  const local = { downloads: () => pending } as LocalModels
  const store = scope.run(() => localDownloads(local, async () => {}))!
  const poll = store.refreshDownloads()
  scope.stop()
  resolve([{ file: 'test.gguf', state: 'running', done: 1, total: 2 }])
  await poll
  expect(store.downloads.value).toEqual([])
  expect(vi.getTimerCount()).toBe(0)
})
