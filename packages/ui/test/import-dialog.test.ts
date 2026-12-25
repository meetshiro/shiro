import { MemoryFs, type ImportSource } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import ImportDialog from '../src/components/home/ImportDialog.vue'
import { createShiroI18n } from '../src/i18n'

// The import dialog as the desktop app drives it (spec 6.19): the native picker hands over a source
// whose files are read one call at a time, and that stops reading once `done()` is called. Once a
// source is picked the dialog shows a loader; while the project is written nothing closes it.

const created = vi.fn()
let create: (o: { fill: (fs: MemoryFs) => Promise<unknown> }) => Promise<string | null>
vi.mock('../src/stores/workspace', () => ({
  useWorkspaceStore: () => ({ canMakeSeries: false, create: (o: never) => create(o) }),
}))
vi.mock('../src/stores/plugins', () => ({
  usePluginsStore: () => ({ libraryImporters: [] }),
}))
vi.mock('../src/stores/onboarding', () => ({
  useOnboardingStore: () => ({ check: vi.fn() }),
}))

beforeAll(async () => {
  await import('../src/assets/brand/heron-empty-static.svg?raw')
  const proto = SVGElement.prototype as unknown as Record<string, unknown>
  proto.getCurrentTime ??= () => 0
  proto.setCurrentTime ??= () => {}
  proto.beginElement ??= () => {}
})
beforeEach(() => setActivePinia(createPinia()))
afterEach(() => {
  document.body.innerHTML = ''
  created.mockReset()
})

function deferred<T = void>() {
  let resolve!: (v: T) => void
  let reject!: (e: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/** A picked Markdown file, as the desktop backend gives it: each read waits for `gate`. */
function picked(gate: Promise<void>) {
  let open = true
  const done = vi.fn(() => {
    open = false
  })
  const source: ImportSource & { done(): void } = {
    name: 'Tides.md',
    files: ['Tides.md'],
    async read() {
      await gate
      if (!open) throw new Error('This import is no longer open')
      return new TextEncoder().encode('## One\n\nFirst.\n\n## Two\n\nSecond.\n')
    },
    done,
  }
  return { source, done }
}

async function mountWith(pickImport: Backend['pickImport']) {
  const open = ref(true)
  const Host = defineComponent(
    () => () =>
      h(ImportDialog, {
        open: open.value,
        'onUpdate:open': (v: boolean) => (open.value = v),
        onCreated: created,
      }),
  )
  mount(Host, {
    attachTo: document.body,
    global: {
      plugins: [createShiroI18n('en')],
      provide: { [BackendKey as symbol]: { pickImport } as unknown as Backend },
    },
  })
  await flushPromises()
  return open
}
const dialog = () => document.querySelector<HTMLElement>('[data-testid="import-dialog"]')
const step = () => dialog()?.dataset.step
const byId = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)

describe('import dialog', () => {
  it('reads behind a loader, shows the preview, then writes the project behind another', async () => {
    const gate = deferred()
    const { source, done } = picked(gate.promise)
    await mountWith(async () => source)
    byId('import-file')!.click()
    await flushPromises()
    expect(step()).toBe('reading')
    expect(byId('import-loader')!.textContent).toContain('Reading Tides.md')
    expect(byId('import-file')).toBeNull()

    gate.resolve()
    await flushPromises()
    expect(step()).toBe('preview')
    expect(byId('import-title')).toBeTruthy()
    expect(byId('import-counts')!.textContent).toContain('2 chapters')

    const write = deferred()
    create = async (o) => {
      await write.promise
      await o.fill(new MemoryFs())
      return 'p1'
    }
    byId('import-run')!.click()
    await flushPromises()
    expect(step()).toBe('importing')
    expect(byId('import-loader')!.textContent).toContain('Importing Tides')
    // Nothing to stop safely while the project is written.
    expect(byId('import-cancel')).toBeNull()
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await flushPromises()
    expect(dialog()).toBeTruthy()

    write.resolve()
    await vi.waitFor(() => expect(step()).toBe('done'))
    expect(done).toHaveBeenCalled()
    byId('import-open')!.click()
    await flushPromises()
    expect(created).toHaveBeenCalledWith('p1')
  })

  it('Cancel while reading closes the dialog, and the read that ends later is dropped', async () => {
    const gate = deferred()
    const { source, done } = picked(gate.promise)
    const open = await mountWith(async () => source)
    byId('import-file')!.click()
    await flushPromises()
    expect(step()).toBe('reading')
    byId('import-cancel')!.click()
    await flushPromises()
    expect(open.value).toBe(false)
    expect(done).toHaveBeenCalled()

    // The read ends after the source was let go: it fails, and the dialog shows nothing of it.
    gate.resolve()
    await flushPromises()
    open.value = true
    await flushPromises()
    expect(step()).toBe('pick')
    expect(document.querySelector('[role="alert"]')).toBeNull()
  })

  it('a source that cannot be read goes back to the choice, with the reason', async () => {
    const gate = deferred()
    const { source, done } = picked(gate.promise)
    await mountWith(async () => source)
    byId('import-file')!.click()
    await flushPromises()
    gate.reject(new Error('Tides.md: permission denied'))
    await flushPromises()
    expect(step()).toBe('pick')
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('permission denied')
    expect(done).toHaveBeenCalled()
  })

  it('a failed write goes back to the preview, with what was set kept', async () => {
    const gate = deferred()
    gate.resolve()
    const { source } = picked(gate.promise)
    await mountWith(async () => source)
    byId('import-file')!.click()
    await vi.waitFor(() => expect(step()).toBe('preview'))
    const title = byId('import-title') as HTMLInputElement
    title.value = 'Tides, again'
    title.dispatchEvent(new Event('input'))
    create = async () => {
      throw new Error('The disk is full')
    }
    byId('import-run')!.click()
    await flushPromises()
    expect(step()).toBe('preview')
    expect((byId('import-title') as HTMLInputElement).value).toBe('Tides, again')
    expect(document.querySelector('[role="alert"]')!.textContent).toContain('The disk is full')
  })

  it('cancelling the native picker stays on the choice', async () => {
    await mountWith(async () => null)
    byId('import-file')!.click()
    await flushPromises()
    expect(step()).toBe('pick')
  })
})
