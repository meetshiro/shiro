import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { SecretLockedError, type Secrets } from '../src/backend/types'
import SecretAccessDialog from '../src/components/shell/SecretAccessDialog.vue'
import { createShiroI18n } from '../src/i18n'
import { resetSecretGate, secretGate, withSecretGate } from '../src/secrets/gate'

// The keychain dialog's heron (docs: keychain access): it wakes when the dialog opens, flies off on
// Continue and tucks its head in on Not now. The answer reaches the gate at once, whatever the
// heron is doing: macOS is never kept waiting for the animation.

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Waits for what the heron's timers lead to, however busy the machine running the tests is. */
const until = (check: () => void) => vi.waitFor(check, { timeout: 5000, interval: 20 })

beforeAll(async () => {
  // The poses the dialog loads when it mounts, loaded here first, as the app has them by the time
  // a dialog opens.
  await Promise.all([
    import('../src/assets/brand/heron-offline-static.svg?raw'),
    import('../src/assets/brand/heron-empty-static.svg?raw'),
  ])
  // happy-dom draws no SMIL: give the svg a clock, as a browser would.
  const proto = SVGElement.prototype as unknown as Record<string, unknown>
  proto.getCurrentTime ??= () => 0
  proto.setCurrentTime ??= () => {}
  proto.beginElement ??= () => {}
})

function locked() {
  const calls: string[] = []
  let open = false
  const inner: Secrets = {
    async get() {
      if (!open) throw new SecretLockedError('needs-approval')
      return 'sk-1'
    },
    async set() {},
    async remove() {},
    async unlock() {
      calls.push('unlock')
      open = true
      return 'ok'
    },
  }
  return { gate: withSecretGate(inner), calls }
}

async function mountDialog() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => null } },
      { path: '/you/:section', name: 'settings', component: { render: () => null } },
    ],
  })
  const w = mount(SecretAccessDialog, {
    attachTo: document.body,
    global: { plugins: [createShiroI18n('en'), router] },
  })
  // The sleeping pose loads with the app; give it the moment it has there.
  await wait(200)
  await flushPromises()
  mounted = w
  return w
}
let mounted: { unmount(): void } | undefined
const dialog = () => document.querySelector('[data-testid="secret-access"]')
const heron = () => document.querySelector<HTMLElement>('[data-testid="secret-access-heron"]')
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('[data-testid="secret-access"] button')].find(
    (b) => b.textContent?.trim() === label,
  )!

afterEach(() => {
  mounted?.unmount()
  mounted = undefined
  resetSecretGate()
})

describe('the keychain dialog’s heron', () => {
  it('wakes when the dialog opens, then watches', async () => {
    const { gate } = locked()
    await mountDialog()
    void gate.get('openai', { ask: true })
    await flushPromises()
    expect(dialog()).not.toBeNull()
    expect(heron()?.dataset.phase).toBe('wake')
    await until(() => expect(heron()?.dataset.phase).toBe('watch'))
  })

  it('on Continue, unlocks at once and flies off before the dialog closes', async () => {
    const { gate, calls } = locked()
    await mountDialog()
    const read = gate.get('openai', { ask: true })
    await flushPromises()
    button('Continue').click()
    await flushPromises()
    // macOS is asked straight away; the dialog stays while the heron leaves.
    expect(calls).toEqual(['unlock'])
    expect(await read).toBe('sk-1')
    expect(secretGate.open).toBe(false)
    expect(dialog()).not.toBeNull()
    expect(heron()?.dataset.phase).toBe('fly')
    await until(() => expect(dialog()).toBeNull())
  })

  it('on Not now, answers at once and the heron goes back to sleep', async () => {
    const { gate, calls } = locked()
    await mountDialog()
    const read = gate.get('openai', { ask: true })
    await flushPromises()
    await until(() => expect(heron()?.dataset.phase).toBe('watch'))
    button('Not now').click()
    await expect(read).rejects.toBeInstanceOf(SecretLockedError)
    expect(calls).toEqual([])
    expect(heron()?.dataset.phase).toBe('rest')
    await until(() => expect(dialog()).toBeNull())
  })
})
