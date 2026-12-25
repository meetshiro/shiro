import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h } from 'vue'
import { useShortcuts } from '../src/composables/useShortcuts'
import { useStrayTyping } from '../src/composables/useStrayTyping'
import { dropKeylessKeys, hasKey } from '../src/keylessKeys'
// Its keydown listener goes on the document as the module loads.
import '../src/stores/sprint'

/** What browser autofill and extensions send: an event named keydown with no key at all. */
const keyless = () => new Event('keydown', { bubbles: true })

/** The errors listeners threw while the page dispatched an event, thrown or reported. */
function thrown(send: () => void): unknown[] {
  const errors: unknown[] = []
  const onError = (e: Event) => errors.push((e as ErrorEvent).error ?? e)
  window.addEventListener('error', onError)
  const log = vi.spyOn(console, 'error').mockImplementation((...a) => void errors.push(a[0]))
  try {
    send()
  } catch (e) {
    errors.push(e)
  } finally {
    window.removeEventListener('error', onError)
    log.mockRestore()
  }
  return errors
}

/** Mounts the window-wide listeners a writer has on while a project is open. */
function mountListeners(onShortcut: () => void) {
  const host = document.createElement('div')
  document.body.append(host)
  const app = createApp(
    defineComponent({
      setup() {
        useShortcuts(() => ({ 'project.search': onShortcut }), true)
        useStrayTyping({ screen: () => 'write', root: () => host })
        return () => h('div')
      },
    }),
  )
  app.use(createPinia())
  app.mount(host)
  return () => {
    app.unmount()
    host.remove()
  }
}

let undo: (() => void)[] = []
afterEach(() => {
  for (const u of undo) u()
  undo = []
})

describe('keyboard events with no key', () => {
  it('tells an event with a key from one without', () => {
    expect(hasKey(new KeyboardEvent('keydown', { key: 'a' }))).toBe(true)
    expect(hasKey(keyless())).toBe(false)
  })

  it('throw in the window and document listeners when nothing stops them (the crash reports)', () => {
    undo.push(mountListeners(() => {}))
    const errors = thrown(() => document.body.dispatchEvent(keyless()))
    expect(String(errors[0])).toContain("reading 'length'")
  })

  it('reach no listener of the app once the window drops them', () => {
    undo.push(dropKeylessKeys(window))
    undo.push(mountListeners(() => {}))
    const seen = vi.fn()
    document.addEventListener('keydown', seen, true)
    window.addEventListener('keydown', seen)
    undo.push(() => {
      document.removeEventListener('keydown', seen, true)
      window.removeEventListener('keydown', seen)
    })
    for (const at of [document.body, document, window] as EventTarget[])
      expect(thrown(() => at.dispatchEvent(keyless()))).toEqual([])
    expect(
      thrown(() => document.body.dispatchEvent(new Event('keyup', { bubbles: true }))),
    ).toEqual([])
    expect(seen).not.toHaveBeenCalled()
  })

  it('leave real keys alone', () => {
    undo.push(dropKeylessKeys(window))
    const seen = vi.fn()
    window.addEventListener('keydown', seen)
    undo.push(() => window.removeEventListener('keydown', seen))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }))
    expect(seen).toHaveBeenCalledOnce()
  })

  it('are dropped by every app Shiro builds, before it mounts', () => {
    // The whole app is too heavy to build here: its builder is read instead.
    const index = readFileSync(resolve(__dirname, '../src/index.ts'), 'utf8')
    const builder = index.slice(index.indexOf('export function createShiroApp'))
    expect(index).toMatch(/import \{ dropKeylessKeys \} from '\.\/keylessKeys'/)
    expect(builder.indexOf('dropKeylessKeys()')).toBeGreaterThan(0)
    expect(builder.indexOf('dropKeylessKeys()')).toBeLessThan(builder.indexOf('createApp(App)'))
  })
})
