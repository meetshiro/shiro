import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Download, type LocalModels } from '../src/backend/types'
import AiModels from '../src/components/settings/AiModels.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'

const file = 'gemma-4-E2B-it-Q4_0.gguf'
const url = 'https://huggingface.co/writer/model/resolve/main/custom.gguf'

function setup(transfers: Download[] = []) {
  const files = [{ file, size: 3 * 1024 ** 3 }]
  const local: LocalModels = {
    installed: vi.fn(async () => [...files]),
    downloads: vi.fn(async () => structuredClone(transfers)),
    start: vi.fn(async () => {}),
    startSearch: vi.fn(async () => {}),
    running: vi.fn(async () => file),
    stop: vi.fn(async () => {}),
    download: vi.fn(async () => {}),
    pause: vi.fn(async () => {}),
    cancel: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
    addFile: vi.fn(async () => null),
  }
  const backend = Object.assign(new MemoryBackend({}), {
    local,
    hardware: vi.fn(async () => ({ machine: 'Test', memory: 16, availableBytes: 6 * 1024 ** 3 })),
    fetch: vi.fn(async () => Response.json({ data: [] })),
  })
  const pinia = createPinia()
  const panel = mount(AiModels, {
    global: {
      plugins: [pinia, createShiroI18n('en')],
      provide: { [BackendKey]: backend },
      stubs: { SpeechModels: true },
    },
  })
  const ai = useAiStore(pinia)
  return { panel, ai, local, files, backend }
}

describe('Local models in Settings', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => vi.useRealTimers())

  it('shows usable context and actual disk size, and frees memory without removing the model', async () => {
    const { panel, ai, local } = setup()
    await ai.refreshLocal()
    await flushPromises()
    const row = panel.get('[data-model="gemma-4-e2b"]')
    expect(row.text()).toContain('16K context')
    expect(row.text()).toContain('3.0 GB')
    const status = panel.get('[data-testid="local-server"]')
    expect(status.text()).toContain('Gemma 4 E2B is in memory')
    await status.get('button').trigger('click')
    await flushPromises()
    expect(local.stop).toHaveBeenCalledOnce()
    expect(local.remove).not.toHaveBeenCalled()
    expect(ai.installed).toEqual([file])
    expect(panel.find('[data-testid="local-server"]').exists()).toBe(false)
    panel.unmount()
  })

  it('shows the memory snapshot and starts the recommended verified download on request', async () => {
    const { panel, ai, local } = setup()
    await ai.refreshLocal()
    await flushPromises()
    expect(panel.text()).toContain('6.0 GB of memory available')
    const pick = panel.findAll('button').find((b) => b.text().includes('Download Gemma 4 E4B'))!
    expect(pick.text()).toContain('GB')
    expect(local.download).not.toHaveBeenCalled()
    await pick.trigger('click')
    await flushPromises()
    expect(local.download).toHaveBeenCalledWith(
      expect.stringContaining('huggingface.co/ggml-org/'),
      'gemma-4-E4B-it-Q4_0.gguf',
      expect.stringMatching(/^[a-f0-9]{64}$/),
    )
    panel.unmount()
    ai.$dispose()
  })

  it('tests the loaded model twice on sample text and reports cache usage', async () => {
    const { panel, ai, backend } = setup()
    await ai.refreshLocal()
    await flushPromises()
    const chunk = {
      choices: [{ index: 0, delta: { content: 'The quay.' }, finish_reason: 'stop' }],
      usage: {
        prompt_tokens: 500,
        completion_tokens: 8,
        prompt_tokens_details: { cached_tokens: 420 },
      },
    }
    backend.fetch.mockClear().mockImplementation(
      async () =>
        new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
          headers: { 'content-type': 'text/event-stream' },
        }),
    )
    const row = panel.get('[data-testid="local-speed"]')
    await row.get('button').trigger('click')
    await vi.waitFor(() => expect(row.text()).toContain('420 cached tokens'))
    expect(row.text()).toContain('8 tokens')
    expect(backend.fetch).toHaveBeenCalledTimes(2)
    expect(ai.localBusy).toBe(false)
    panel.unmount()
  })

  it('can stop a speed test without displaying an error or a stale result', async () => {
    const { panel, ai } = setup()
    await ai.refreshLocal()
    await flushPromises()
    const measure = vi
      .spyOn(ai, 'benchmarkLocal')
      .mockImplementation(
        (_file, signal) =>
          new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
      )
    const row = panel.get('[data-testid="local-speed"]')
    await row.get('button').trigger('click')
    expect(row.get('button').text()).toBe('Cancel')
    await row.get('button').trigger('click')
    await flushPromises()
    expect(measure.mock.calls[0]![1].aborted).toBe(true)
    expect(panel.find('[role=alert]').exists()).toBe(false)
    panel.unmount()
  })

  it('keeps tracking after leaving Settings and only scans the folder on completion', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const transfers: Download[] = [
      { file: 'custom.gguf', url, state: 'running', done: 50, total: 100 },
    ]
    const { panel, ai, local, files } = setup(transfers)
    await flushPromises()
    const bar = panel.get('[role="progressbar"]')
    expect(bar.attributes('aria-valuenow')).toBe('50')
    await panel.get('[aria-label="Pause"]').trigger('click')
    await flushPromises()
    expect(local.pause).toHaveBeenCalledWith('custom.gguf')
    panel.unmount()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(local.installed).not.toHaveBeenCalled()
    expect(local.running).toHaveBeenCalledOnce()
    transfers.length = 0
    files.push({ file: 'custom.gguf', size: 100 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(ai.choices.some((c) => c.ref.modelId === 'custom.gguf')).toBe(true)
    expect(local.installed).toHaveBeenCalledOnce()
    const polls = vi.mocked(local.downloads).mock.calls.length
    await vi.advanceTimersByTimeAsync(10_000)
    expect(local.downloads).toHaveBeenCalledTimes(polls)
    ai.$dispose()
  })

  it('resumes a legacy partial from the catalogue without a saved URL', async () => {
    const name = 'gemma-4-E4B-it-Q4_0.gguf'
    const { panel, ai, local } = setup([
      { file: name, state: 'paused', done: 2894401043, total: 0 },
    ])
    await flushPromises()
    expect(panel.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('62')
    await panel.get('[aria-label="Resume"]').trigger('click')
    expect(local.download).toHaveBeenCalledWith(
      expect.stringContaining('huggingface.co/ggml-org/'),
      name,
      expect.stringMatching(/^[a-f0-9]{64}$/),
    )
    panel.unmount()
    ai.$dispose()
  })

  it('shows network backoff and reattaches after the window reopens at 63%', async () => {
    const transfers: Download[] = [
      { file: 'custom.gguf', url, state: 'running', waiting: true, done: 63, total: 100 },
    ]
    const first = setup(transfers)
    await flushPromises()
    expect(first.panel.text()).toContain('Waiting for connection')
    expect(first.panel.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('63')
    first.panel.unmount()
    first.ai.$dispose()
    const next = setup(transfers)
    await flushPromises()
    expect(next.panel.text()).toContain('Waiting for connection')
    transfers[0]!.waiting = false
    transfers[0]!.done = 75
    await next.ai.refreshDownloads()
    expect(next.panel.text()).not.toContain('Waiting for connection')
    expect(next.panel.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('75')
    expect(next.local.download).not.toHaveBeenCalled()
    next.panel.unmount()
    next.ai.$dispose()
  })

  it('shows how much disk space is missing and lets the user resume', async () => {
    const { panel, ai, local } = setup([
      {
        file: 'custom.gguf',
        url,
        state: 'paused',
        done: 63,
        total: 100,
        error: 'Free at least 40 more MiB and resume.',
      },
    ])
    await flushPromises()
    expect(panel.text()).toContain('40 more MiB')
    await panel.get('[aria-label="Resume"]').trigger('click')
    expect(local.download).toHaveBeenCalledWith(url, 'custom.gguf', undefined)
    panel.unmount()
    ai.$dispose()
  })

  it('shows a custom transfer failure inline and retries with the original source and checksum', async () => {
    const { panel, local } = setup([
      {
        file: 'custom.gguf',
        url,
        state: 'error',
        done: 0,
        total: 100,
        sha256: 'abc',
        error: 'Disk full',
      },
    ])
    await flushPromises()
    expect(panel.get('[data-family="own"]').text()).toContain('Disk full')
    await panel.get('[aria-label="Resume"]').trigger('click')
    expect(local.download).toHaveBeenCalledWith(url, 'custom.gguf', 'abc')
    panel.unmount()
  })
})
