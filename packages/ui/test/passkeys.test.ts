import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import {
  hostUnderRpId,
  PasskeyAutofill,
  PasskeyError,
  passkeyAppOf,
  passkeyFailure,
  passkeysUsableHere,
  quietAfter,
} from '../src/cloud/passkeys'
import PasskeySettings from '../src/components/settings/PasskeySettings.vue'
import SignInPanel from '../src/components/settings/SignInPanel.vue'
import TwoStepSettings from '../src/components/settings/TwoStepSettings.vue'
import { createShiroI18n } from '../src/i18n'
import { fakePasskeys, memorySecrets, server } from './cloud-server'

/** A teleport that renders where it stands: a dialog's parts are found in the wrapper. */
const inPlace = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', slots.default?.()),
})

// Passkeys in the app: the gate that decides whether they show, the one autofill request the
// sign-in panels share, and the screens that use them.

describe('the passkeys gate', () => {
  it('takes a host that is the RP ID or under it, never one that only ends with its letters', () => {
    expect(hostUnderRpId('meetshiro.com', 'meetshiro.com')).toBe(true)
    expect(hostUnderRpId('app.meetshiro.com', 'meetshiro.com')).toBe(true)
    expect(hostUnderRpId('admin.app.meetshiro.com', 'meetshiro.com')).toBe(true)
    expect(hostUnderRpId('APP.MeetShiro.com', 'meetshiro.com')).toBe(true)
    expect(hostUnderRpId('notmeetshiro.com', 'meetshiro.com')).toBe(false)
    expect(hostUnderRpId('meetshiro.com.evil.example', 'meetshiro.com')).toBe(false)
    expect(hostUnderRpId('meetshiro.co', 'meetshiro.com')).toBe(false)
    expect(hostUnderRpId('localhost', 'localhost')).toBe(true)
    expect(hostUnderRpId('localhost', 'meetshiro.com')).toBe(false)
    expect(hostUnderRpId('meetshiro.com', '')).toBe(false)
    expect(hostUnderRpId('', 'meetshiro.com')).toBe(false)
  })

  describe('in a browser', () => {
    const had = (globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential
    afterEach(() => {
      ;(globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential = had
    })

    it('needs WebAuthn, a secure page and a host under the RP ID', () => {
      const page = (protocol: string, hostname: string) => ({ protocol, hostname })
      ;(globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential = undefined
      expect(passkeysUsableHere('meetshiro.com', page('https:', 'app.meetshiro.com'))).toBe(false)
      ;(globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential = class {}
      expect(passkeysUsableHere('meetshiro.com', page('https:', 'app.meetshiro.com'))).toBe(true)
      expect(passkeysUsableHere('meetshiro.com', page('https:', 'notmeetshiro.com'))).toBe(false)
      expect(passkeysUsableHere('localhost', page('http:', 'localhost'))).toBe(true)
      expect(passkeysUsableHere('example.com', page('http:', 'example.com'))).toBe(false)
      // The shells' webviews have WebAuthn, on an origin that can never use the RP ID.
      expect(passkeysUsableHere('meetshiro.com', page('tauri:', 'localhost'))).toBe(false)
      expect(passkeysUsableHere('meetshiro.com', page('http:', 'tauri.localhost'))).toBe(false)
    })
  })

  it('tells a sheet the app stopped, one the writer closed, and a provider that holds one', () => {
    expect(passkeyFailure(new PasskeyError('aborted'))).toBe('aborted')
    // What @simplewebauthn/browser throws: WebAuthnError, named after the DOM error it wraps.
    const named = (name: string, code?: string) => Object.assign(new Error('x'), { name, code })
    expect(passkeyFailure(named('AbortError', 'ERROR_CEREMONY_ABORTED'))).toBe('aborted')
    expect(passkeyFailure(named('NotAllowedError', 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY'))).toBe(
      'notAllowed',
    )
    expect(
      passkeyFailure(named('InvalidStateError', 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED')),
    ).toBe('exists')
    expect(passkeyFailure(named('SecurityError', 'ERROR_INVALID_RP_ID'))).toBe('failed')
    // Shiro Cloud's own refusals are not the passkey's.
    expect(passkeyFailure(new Error('network'))).toBeNull()
    expect(passkeyFailure(null)).toBeNull()
    expect(quietAfter(0, 1000)).toBe(false)
    expect(quietAfter(0, 60_000)).toBe(true)
  })
})

describe('the autofill request', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  /** A tab whose visibility the test sets, and a run whose answers it gives. */
  function setup() {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' })
    const runs: { live: () => boolean; settle: (r: 'again' | 'wait' | 'done') => void }[] = []
    let cancels = 0
    const autofill = new PasskeyAutofill(
      (live) => new Promise((settle) => runs.push({ live, settle })),
      () => cancels++,
      { document: doc as unknown as Document },
    )
    const show = (on: boolean) => {
      doc.visibilityState = on ? 'visible' : 'hidden'
      doc.dispatchEvent(new Event('visibilitychange'))
    }
    return { autofill, runs, cancels: () => cancels, show }
  }

  it('is renewed every 4 minutes while the tab is shown, and once when it is shown again', async () => {
    const { autofill, runs, show } = setup()
    const panel = {}
    autofill.start(panel)
    expect(runs).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(4 * 60_000 - 1)
    expect(runs).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(runs).toHaveLength(2)
    // Only the newest request counts.
    expect(runs[0]!.live()).toBe(false)
    expect(runs[1]!.live()).toBe(true)
    // A tab nobody looks at keeps its request until it is shown again: then it is renewed once.
    show(false)
    await vi.advanceTimersByTimeAsync(12 * 60_000)
    expect(runs).toHaveLength(2)
    show(true)
    expect(runs).toHaveLength(3)
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(runs).toHaveLength(4)
  })

  it('never starts again at once after a request ended without a passkey', async () => {
    const { autofill, runs } = setup()
    autofill.start({})
    // The request was stopped, or could not start: it waits for the next renewal, not a loop.
    runs[0]!.settle('wait')
    await vi.advanceTimersByTimeAsync(0)
    expect(runs).toHaveLength(1)
    // An answer from a request that is no longer the newest changes nothing.
    await vi.advanceTimersByTimeAsync(4 * 60_000)
    expect(runs).toHaveLength(2)
    runs[0]!.settle('again')
    await vi.advanceTimersByTimeAsync(0)
    expect(runs).toHaveLength(2)
    // The writer picked a passkey Shiro Cloud did not know: the autofill offers them again.
    runs[1]!.settle('again')
    await vi.advanceTimersByTimeAsync(0)
    expect(runs).toHaveLength(3)
    // Signed in: nothing waits any more.
    runs[2]!.settle('done')
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(runs).toHaveLength(3)
  })

  it('keeps one request for the panel shown last, and gives it back to the one before', async () => {
    const { autofill, runs, cancels } = setup()
    const settings = {}
    const plan = {}
    autofill.start(settings)
    autofill.start(plan)
    expect(autofill.holds(plan)).toBe(true)
    expect(runs).toHaveLength(2)
    // The same panel asking again starts nothing new.
    autofill.start(plan)
    expect(runs).toHaveLength(2)
    // The panel underneath goes: the one on top keeps its request.
    autofill.stop(settings)
    expect(runs).toHaveLength(2)
    expect(cancels()).toBe(0)
    autofill.start(settings)
    expect(runs).toHaveLength(3)
    // The one on top goes: the one before it takes the request back.
    autofill.stop(settings)
    expect(autofill.holds(plan)).toBe(true)
    expect(runs).toHaveLength(4)
    // The last one goes: the request stops, and the clock with it.
    autofill.stop(plan)
    expect(cancels()).toBe(1)
    expect(runs[3]!.live()).toBe(false)
    await vi.advanceTimersByTimeAsync(20 * 60_000)
    expect(runs).toHaveLength(4)
    // Stopping a panel that holds nothing does nothing.
    autofill.stop(plan)
    expect(cancels()).toBe(1)
  })
})

// ---------------------------------------------------------------------------------- the screens

const mounted: VueWrapper[] = []
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  document.body.innerHTML = ''
  localStorage.clear()
})

/** The app as a page: Shiro Cloud in memory, cloud only (the web), with passkeys or without. */
function app(
  o: {
    passkeys?: boolean
    held?: boolean
    base?: Backend | null
    openExternal?: (url: string) => void
    /** This device's name: a phone app's, or any other. */
    device?: string
  } = {},
) {
  const s = server()
  if (o.held)
    s.passkeys.list.push({
      id: 'pk0',
      credentialId: 'cred-1',
      name: 'iCloud Keychain',
      synced: true,
      createdAt: '2026-11-01T00:00:00Z',
      createdOn: 'web',
      lastUsedAt: null,
    })
  const { runner, fake } = fakePasskeys()
  const cloud = new Cloud({
    device: o.device ?? 'Test',
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
    ...(o.passkeys === false ? {} : { passkeys: runner }),
  })
  const backend = withCloud(o.base === undefined ? null : o.base, cloud)
  if (o.openExternal) backend.openExternal = o.openExternal
  const pinia = createPinia()
  const i18n = createShiroI18n('en')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
  // Dialogs render in place (no teleport), so a test finds their parts in the wrapper.
  const show = (c: Parameters<typeof mount>[0], props?: Record<string, unknown>) => {
    const w = mount(c, {
      props,
      attachTo: document.body,
      global: {
        plugins: [pinia, i18n, router],
        provide: { [BackendKey]: backend },
        stubs: { teleport: inPlace },
      },
    })
    mounted.push(w as VueWrapper)
    return w
  }
  return { s, cloud, fake, show }
}
const testId = (w: VueWrapper, id: string) => w.find(`[data-testid="${id}"]`)

describe('the sign-in panel with passkeys', () => {
  it('shows nothing new and asks nothing where the host runs no passkeys (the desktop app)', async () => {
    const { s, show } = app({ passkeys: false, base: new MemoryBackend({ projects: {} }) })
    const w = show(SignInPanel)
    await flushPromises()
    expect(testId(w, 'sign-in-passkey').exists()).toBe(false)
    expect(testId(w, 'sign-in-email').attributes('autocomplete')).toBe('email')
    expect(s.calls).toEqual([])
  })

  it('shows them in a phone app only once Shiro Cloud says it takes that app’s passkeys', async () => {
    expect(passkeyAppOf('Shiro on iPhone')).toBe('ios')
    expect(passkeyAppOf('Shiro on Android')).toBe('android')
    for (const other of ['Shiro on the web', 'Shiro for desktop', 'Test'])
      expect(passkeyAppOf(other), other).toBeNull()
    for (const [device, apps, shown] of [
      // An older server, or one whose phone setting is still off: it only names the RP ID.
      ['Shiro on iPhone', null, false],
      ['Shiro on iPhone', ['android'], false],
      ['Shiro on iPhone', ['ios'], true],
      ['Shiro on Android', ['ios'], false],
      ['Shiro on Android', ['android'], true],
      // The web app has nothing to wait for.
      ['Shiro on the web', null, true],
    ] as const) {
      const { s, cloud, show } = app({ held: true, device })
      s.passkeys.apps = apps ? [...apps] : null
      const w = show(SignInPanel, { mode: 'return' })
      await flushPromises()
      const said = `${device}, ${apps}`
      expect(testId(w, 'sign-in-passkey').exists(), said).toBe(shown)
      expect(testId(w, 'sign-in-email').attributes('autocomplete'), said).toBe(
        shown ? 'email webauthn' : 'email',
      )
      expect(cloud.state.passkeys, said).toBe(shown ? 'localhost' : null)
      w.unmount()
      mounted.splice(mounted.indexOf(w as VueWrapper), 1)
    }
  })

  it('leaves the button off under Create account, where someone new has no passkey, and keeps the autofill', async () => {
    const { show } = app({ held: true })
    const join = show(SignInPanel, { mode: 'join' })
    await flushPromises()
    expect(testId(join, 'sign-in-passkey').exists()).toBe(false)
    expect(testId(join, 'sign-in-email').attributes('autocomplete')).toBe('email webauthn')
    const back = show(SignInPanel, { mode: 'return' })
    await flushPromises()
    expect(testId(back, 'sign-in-passkey').text()).toBe('Sign in with a passkey')
  })

  it('offers the button and the autofill, and keeps one autofill request for every panel', async () => {
    const { s, fake, show } = app({ held: true })
    const first = show(SignInPanel)
    await flushPromises()
    expect(testId(first, 'sign-in-passkey').text()).toBe('Sign in with a passkey')
    expect(testId(first, 'sign-in-email').attributes('autocomplete')).toBe('email webauthn')
    // One ask of the providers serves Apple and passkeys both.
    expect(s.calls.filter((c) => c === 'GET /auth/providers')).toHaveLength(1)
    expect(fake.waiting).toBe(true)
    expect(fake.calls).toEqual(['autofill'])
    // The password form keeps its own first word.
    await testId(first, 'use-password').trigger('click')
    expect(testId(first, 'sign-in-email').attributes('autocomplete')).toBe('username webauthn')

    // A second panel takes the request; when it goes, the first takes it back; nothing loops.
    const second = show(SignInPanel)
    await flushPromises()
    expect(fake.calls).toEqual(['autofill', 'autofill'])
    second.unmount()
    mounted.splice(mounted.indexOf(second as VueWrapper), 1)
    await flushPromises()
    expect(fake.calls).toEqual(['autofill', 'autofill', 'autofill'])
    expect(fake.waiting).toBe(true)
    first.unmount()
    mounted.splice(mounted.indexOf(first as VueWrapper), 1)
    await flushPromises()
    expect(fake.calls.at(-1)).toBe('cancel')
    expect(fake.waiting).toBe(false)
    expect(document.querySelector('[data-testid="sign-in-error"]')).toBeNull()
  })

  it('signs in from the autofill', async () => {
    const { cloud, fake, show } = app({ held: true })
    show(SignInPanel)
    await flushPromises()
    fake.pick()
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })

  it('signs in with the button, says nothing of a closed sheet, and says what Shiro Cloud refused', async () => {
    const { cloud, fake, show } = app({ held: true })
    const w = show(SignInPanel)
    await flushPromises()
    // A closed sheet: nothing said, and the autofill offers passkeys again.
    fake.refuse = 'notAllowed'
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-error').exists()).toBe(false)
    expect(fake.waiting).toBe(true)
    // A passkey Shiro Cloud does not know.
    fake.use = 'cred-removed'
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-error').text()).toBe(
      'Shiro doesn’t know this passkey. It may have been removed. Sign in with your email.',
    )
    expect(fake.signals).toEqual([
      { kind: 'unknown', rpId: 'localhost', credentialId: 'cred-removed' },
    ])
    // One that does not verify.
    fake.use = 'cred-1'
    fake.signature = 'bad'
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-error').text()).toBe(
      'That didn’t work. Try again, or sign in with your email.',
    )
    fake.signature = 'sig'
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })

  it('says a passkey whose counter went back the same quiet way, and never offers it again at once', async () => {
    const { cloud, fake, show } = app({ held: true })
    const w = show(SignInPanel)
    await flushPromises()
    fake.signature = 'cloned'
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-error').text()).toBe(
      'That didn’t work. Try again, or sign in with your email.',
    )
    expect(cloud.signedIn).toBe(false)

    // From the autofill: said too, and no new request starts until the next renewal.
    const auto = app({ held: true })
    const a = auto.show(SignInPanel)
    await flushPromises()
    auto.fake.signature = 'cloned'
    auto.fake.pick()
    await flushPromises()
    expect(testId(a, 'sign-in-error').text()).toBe(
      'That didn’t work. Try again, or sign in with your email.',
    )
    expect(auto.fake.calls).toEqual(['autofill'])
    expect(auto.fake.waiting).toBe(false)
    expect(auto.cloud.signedIn).toBe(false)
  })

  it('tells the provider the passkeys the account holds once signed in, and keeps the list for Settings', async () => {
    const { s, fake, show } = app({ held: true })
    const w = show(SignInPanel)
    await flushPromises()
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(s.calls).toContain('GET /passkeys')
    expect(fake.signals.at(-1)).toEqual({
      kind: 'accepted',
      rpId: 'localhost',
      userId: 'aGFuZGxl',
      credentialIds: ['cred-1'],
    })
    // Settings finds the list already there.
    const settings = show(PasskeySettings, { open: true })
    expect(testId(settings, 'passkey-name').text()).toBe('iCloud Keychain')
  })

  it('tells the provider nothing of the list when it cannot be loaded, or comes without credential ids', async () => {
    const failing = app({ held: true })
    const w = failing.show(SignInPanel)
    await flushPromises()
    // The list cannot be loaded once signed in.
    failing.cloud.passkeys = () => Promise.reject(new Error('offline'))
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(failing.cloud.signedIn).toBe(true)
    expect(failing.fake.signals.map((x) => x.kind)).toEqual(['details'])

    const older = app({ held: true })
    older.s.passkeys.withoutId = ['pk0']
    const o = older.show(SignInPanel)
    await flushPromises()
    await testId(o, 'sign-in-passkey').trigger('click')
    await flushPromises()
    expect(older.cloud.signedIn).toBe(true)
    expect(older.s.calls).toContain('GET /passkeys')
    expect(older.fake.signals.map((x) => x.kind)).toEqual(['details'])
  })

  it('asks for the code first, the passkey a link under it whose sheet opens in the press', async () => {
    const { s, cloud, fake, show } = app({ held: true })
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    const w = show(SignInPanel)
    await flushPromises()
    await testId(w, 'sign-in-email').setValue('ines@example.com')
    await w.find('form.signin').trigger('submit')
    await flushPromises()
    await testId(w, 'sign-in-code-open').trigger('click')
    await testId(w, 'sign-in-code-input').setValue('654321')
    await flushPromises()
    const button = testId(w, 'sign-in-second-passkey')
    expect(button.text()).toBe('Use a passkey instead')
    // The code first: the caret is in its boxes, and the sheet is never opened unpressed.
    expect(document.activeElement).toBe(testId(w, 'sign-in-second-input').element)
    expect(fake.calls.filter((c) => c === 'get')).toHaveLength(0)
    expect(w.find('[data-testid="sign-in-second-form"] label').text()).toBe('Code')
    expect(testId(w, 'sign-in-second-recovery').exists()).toBe(true)
    // The options were fetched ahead: the press asks the browser at once, with no network wait
    // before it (Safari opens no sheet after one).
    expect(s.calls.filter((c) => c === 'POST /auth/sign-in/second/options')).toHaveLength(1)
    await button.trigger('click')
    expect(fake.calls.filter((c) => c === 'get')).toHaveLength(1)
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })

  it('leaves the code when the account no longer holds a passkey for the second step', async () => {
    const { s, cloud, show } = app({ held: true })
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    const w = show(SignInPanel)
    await flushPromises()
    await testId(w, 'sign-in-email').setValue('ines@example.com')
    await w.find('form.signin').trigger('submit')
    await flushPromises()
    await testId(w, 'sign-in-code-open').trigger('click')
    await testId(w, 'sign-in-code-input').setValue('654321')
    await flushPromises()
    s.passkeys.list = []
    await testId(w, 'sign-in-second-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-second-passkey').exists()).toBe(false)
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(document.activeElement).toBe(testId(w, 'sign-in-second-input').element)
    await testId(w, 'sign-in-second-input').setValue('111222')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })
})

describe('Settings › Profile, Passkeys', () => {
  async function signedIn(o: Parameters<typeof app>[0] = {}) {
    const a = app(o)
    await a.cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    // The account as Shiro Cloud has it now (with its passkeys counted).
    await a.cloud.refreshAccount()
    return a
  }

  it('is not there where Shiro Cloud takes no passkeys, and asks nothing where the app runs none', async () => {
    const old = await signedIn()
    old.s.passkeys.rpId = undefined
    const w = old.show(TwoStepSettings)
    await flushPromises()
    expect(testId(w, 'two-step-passkeys').exists()).toBe(false)

    const desktop = await signedIn({ passkeys: false, base: new MemoryBackend({ projects: {} }) })
    const before = desktop.s.calls.length
    const d = desktop.show(TwoStepSettings)
    await flushPromises()
    expect(testId(d, 'two-step-passkeys').exists()).toBe(false)
    expect(desktop.s.calls.slice(before)).not.toContain('GET /passkeys')
  })

  it('lists and removes passkeys where the app cannot make them, and points to the web', async () => {
    const opened: string[] = []
    const { s, show } = await signedIn({
      passkeys: false,
      held: true,
      base: new MemoryBackend({ projects: {} }),
      openExternal: (u) => opened.push(u),
    })
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    expect(testId(w, 'passkeys').text()).toContain('Add passkeys in Shiro on the web.')
    expect(testId(w, 'passkeys-add').exists()).toBe(false)
    expect(testId(w, 'passkey-name').text()).toBe('iCloud Keychain')
    const row = testId(w, 'passkey-row').text()
    expect(row).toContain('Synced')
    expect(row).toContain('in Shiro on the web')
    expect(row).toContain('Not used yet')
    await testId(w, 'passkeys-web').trigger('click')
    expect(opened).toEqual(['https://app.meetshiro.com/#/settings/profile'])
    await testId(w, 'passkey-remove').trigger('click')
    expect(testId(w, 'passkeys-remove').text()).toContain(
      'Remove iCloud Keychain? You can still sign in with your email.',
    )
    await testId(w, 'passkey-remove-confirm').trigger('click')
    await flushPromises()
    expect(s.passkeys.list).toEqual([])
    expect(testId(w, 'passkey-row').exists()).toBe(false)
  })

  it('adds a passkey with the emailed code, then offers its name to keep or change', async () => {
    const { s, fake, show } = await signedIn()
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    expect(testId(w, 'passkeys').text()).toContain(
      'Sign in with your face, fingerprint or device PIN instead of an email.',
    )
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    // No passkey and no two-step sign-in: the emailed code is the proof, and it went out.
    expect(s.passkeys.emailed).toBe(true)
    expect(testId(w, 'passkeys-prove').text()).toContain('We sent a code to ines@example.com.')
    expect(testId(w, 'passkeys-prove-other').exists()).toBe(false)
    // A wrong code is said and typed over.
    await testId(w, 'passkeys-code').setValue('000000')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe('That is not the code. Check it and try again.')
    expect((testId(w, 'passkeys-code').element as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(testId(w, 'passkeys-code').element)
    expect(testId(w, 'passkeys-resend').exists()).toBe(false)
    await testId(w, 'passkeys-code').setValue('135790')
    await flushPromises()
    // Proven: the sheet waits for a press of its own, which a browser lets through.
    expect(fake.calls).toEqual([])
    expect(testId(w, 'passkeys-error').exists()).toBe(false)
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['create'])
    const name = testId(w, 'passkey-name-input')
    expect((name.element as HTMLInputElement).value).toBe('iCloud Keychain')
    await name.setValue('Mac at home')
    await w.find('form.step').trigger('submit')
    await flushPromises()
    expect(s.passkeys.list.map((p) => p.name)).toEqual(['Mac at home'])
    expect(testId(w, 'passkey-name').text()).toBe('Mac at home')
  })

  it('asks for a passkey first when the account has one, with a link to the next proof', async () => {
    const { s, fake, show } = await signedIn({ held: true })
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-prove-passkey').text()).toBe('Use a passkey')
    expect(testId(w, 'passkeys-prove-other').text()).toBe('Email me a code instead')
    // Nothing sent and no sheet opened until the writer chooses.
    expect(s.passkeys.emailed).toBe(false)
    expect(fake.calls).toEqual([])
    await testId(w, 'passkeys-prove-other').trigger('click')
    await flushPromises()
    expect(s.passkeys.emailed).toBe(true)
    // Back to the passkey: its sheet proves it is the writer, then the one that makes the new one.
    await testId(w, 'passkeys-prove-other').trigger('click')
    await flushPromises()
    await testId(w, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['get'])
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['get', 'create'])
    expect(testId(w, 'passkey-name-input').exists()).toBe(true)
    expect(s.passkeys.list).toHaveLength(2)
  })

  it('keeps the proof when the sheet is closed, and says when the provider already holds one', async () => {
    const { fake, show, s } = await signedIn({ held: true })
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    fake.refuse = 'notAllowed'
    fake.refuseOn = 'create'
    await testId(w, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-error').exists()).toBe(false)
    // A sheet back at once most likely never showed: it is said, never left silent.
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe(
      'Your browser didn’t open its passkey window. Press Create the passkey again, or try another browser.',
    )
    // One closed after a while says nothing was added.
    fake.refuse = 'notAllowed'
    let now = Date.now()
    const later = vi.spyOn(Date, 'now').mockImplementation(() => (now += 3000))
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    later.mockRestore()
    expect(testId(w, 'passkeys-error').text()).toBe(
      'No passkey was added. Press Create the passkey to try again.',
    )
    // Pressed again: the sheet that makes it, with no second proof.
    const proofs = s.calls.filter((c) => c === 'POST /passkeys/options').length
    fake.refuse = 'exists'
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe('This passkey is already on your account.')
    expect(s.calls.filter((c) => c === 'POST /passkeys/options').length).toBe(proofs)
    // An email that cannot go: nothing is added, and the writer hears why.
    s.passkeys.mailDown = true
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toContain('so it was not added')
    expect(s.passkeys.list).toHaveLength(1)
    // The options were spent on it: the next press proves it is the writer again.
    expect(testId(w, 'passkeys-create').exists()).toBe(false)
    expect(document.activeElement).toBe(testId(w, 'passkeys-prove-passkey').element)
    s.passkeys.mailDown = false
    fake.calls.length = 0
    await testId(w, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['get', 'create'])
    expect(s.passkeys.list).toHaveLength(2)
  })

  it('asks for the proof again when Shiro Cloud no longer takes the options held', async () => {
    const { show, s } = await signedIn({ held: true })
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    await testId(w, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    // Replaced meanwhile, by options asked in another tab.
    s.passkeys.proven = false
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe('That didn’t work. Try again.')
    expect(testId(w, 'passkeys-create').exists()).toBe(false)
    expect(testId(w, 'passkeys-prove-passkey').exists()).toBe(true)
    // Pressed again, it is not refused forever: proven, then made.
    await testId(w, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkey-name-input').exists()).toBe(true)
    expect(s.passkeys.list).toHaveLength(2)
  })

  it('says when the emailed code is over, and sends a new one when asked', async () => {
    const { s, show } = await signedIn()
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    for (let i = 0; i < 4; i++) {
      await testId(w, 'passkeys-code').setValue('000000')
      await flushPromises()
      expect(testId(w, 'passkeys-error').text()).toBe(
        'That is not the code. Check it and try again.',
      )
    }
    // The fifth wrong one leaves it no tries: it is over, said as the confirmation email says it.
    await testId(w, 'passkeys-code').setValue('000000')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe(
      'That code is over. Resend the email for a new one.',
    )
    expect((testId(w, 'passkeys-code').element as HTMLInputElement).value).toBe('')
    const resend = testId(w, 'passkeys-resend')
    expect(resend.text()).toBe('Resend email')
    expect(document.activeElement).toBe(resend.element)
    expect(s.passkeys.emailsSent).toBe(1)
    await resend.trigger('click')
    await flushPromises()
    expect(s.passkeys.emailsSent).toBe(2)
    expect(testId(w, 'passkeys-error').exists()).toBe(false)
    expect(testId(w, 'passkeys-resend').exists()).toBe(false)
    expect(document.activeElement).toBe(testId(w, 'passkeys-code').element)
    await testId(w, 'passkeys-code').setValue('135790')
    await flushPromises()
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkey-name-input').exists()).toBe(true)
  })

  it('types over a wrong authenticator code, and says a passkey proof that failed quietly', async () => {
    const coded = await signedIn()
    coded.s.signIn.twoStep = true
    await coded.cloud.refreshAccount()
    const w = coded.show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    expect(testId(w, 'passkeys-prove').text()).toContain(
      'Type the code from your authenticator app.',
    )
    expect(coded.s.passkeys.emailed).toBe(false)
    await testId(w, 'passkeys-code').setValue('000000')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe('That is not the code. Check it and try again.')
    expect((testId(w, 'passkeys-code').element as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe(testId(w, 'passkeys-code').element)
    // Too many wrong codes in the hour.
    coded.s.passkeys.wrongCodes = 5
    await testId(w, 'passkeys-code').setValue('111222')
    await flushPromises()
    expect(testId(w, 'passkeys-error').text()).toBe('Too many wrong codes. Try again in an hour.')

    const keyed = await signedIn({ held: true })
    const k = keyed.show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(k, 'passkeys-add').trigger('click')
    await flushPromises()
    keyed.fake.signature = 'bad'
    await testId(k, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    expect(testId(k, 'passkeys-error').text()).toBe('That didn’t work. Try again.')
    expect(keyed.fake.calls).toEqual(['get'])
  })

  it('follows the account when what it holds changed on another device', async () => {
    // The most it can hold, reached meanwhile: the list again, and the line that says so.
    const full = await signedIn({ held: true })
    const f = full.show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(f, 'passkeys-add').trigger('click')
    await flushPromises()
    await testId(f, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    full.s.passkeys.most = 1
    await testId(f, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(f, 'passkeys-prove').exists()).toBe(false)
    expect(testId(f, 'passkeys-most').text()).toBe(
      'You have 1 passkeys, the most an account can have.',
    )
    expect(full.s.calls.filter((c) => c === 'GET /passkeys')).toHaveLength(2)

    // A passkey already on an account.
    const taken = await signedIn({ held: true })
    taken.s.passkeys.elsewhere = ['cred-new']
    const t = taken.show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(t, 'passkeys-add').trigger('click')
    await flushPromises()
    await testId(t, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    await testId(t, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(testId(t, 'passkeys-error').text()).toBe('This passkey is already on your account.')

    // Two-step sign-in turned on: the emailed code is no longer a proof, the app's code is.
    const turned = await signedIn()
    const u = turned.show(PasskeySettings, { open: true })
    await flushPromises()
    turned.s.signIn.twoStep = true
    await testId(u, 'passkeys-add').trigger('click')
    await flushPromises()
    expect(turned.s.calls).toContain('POST /passkeys/email')
    expect(testId(u, 'passkeys-prove').text()).toContain(
      'Type the code from your authenticator app.',
    )
    expect(testId(u, 'passkeys-error').exists()).toBe(false)
    expect(document.activeElement).toBe(testId(u, 'passkeys-code').element)

    // Its last passkey removed: the emailed code is what is left, and it goes out.
    const emptied = await signedIn({ held: true })
    const e = emptied.show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(e, 'passkeys-add').trigger('click')
    await flushPromises()
    emptied.s.passkeys.list = []
    await testId(e, 'passkeys-prove-passkey').trigger('click')
    await flushPromises()
    expect(emptied.s.passkeys.emailed).toBe(true)
    expect(testId(e, 'passkeys-prove').text()).toContain('We sent a code to ines@example.com.')
  })

  it('tells the provider a passkey removed here is gone, and takes one removed elsewhere as gone', async () => {
    const { s, fake, show } = await signedIn({ held: true })
    s.passkeys.list.push({ ...s.passkeys.list[0]!, id: 'pk9', credentialId: 'cred-9' })
    s.passkeys.withoutId = ['pk9']
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    await w.findAll('[data-testid="passkey-remove"]')[0]!.trigger('click')
    await testId(w, 'passkey-remove-confirm').trigger('click')
    await flushPromises()
    expect(fake.signals).toEqual([{ kind: 'unknown', rpId: 'localhost', credentialId: 'cred-1' }])
    // One whose credential id an older Shiro Cloud left out: nothing to tell.
    await testId(w, 'passkey-remove').trigger('click')
    await testId(w, 'passkey-remove-confirm').trigger('click')
    await flushPromises()
    expect(fake.signals).toHaveLength(1)
    expect(testId(w, 'passkey-row').exists()).toBe(false)

    // Removed on another device while the screen showed it: it goes from the list, unsaid.
    const other = await signedIn({ held: true })
    const o = other.show(PasskeySettings, { open: true })
    await flushPromises()
    other.s.passkeys.list = []
    await testId(o, 'passkey-rename').trigger('click')
    await testId(o, 'passkey-name-input').setValue('Laptop')
    await o.find('form.step').trigger('submit')
    await flushPromises()
    expect(testId(o, 'passkey-row').exists()).toBe(false)
    expect(testId(o, 'passkeys-error').exists()).toBe(false)
  })

  it('says when the account holds the most passkeys it can, with no way to add another', async () => {
    const { s, show } = await signedIn({ held: true })
    s.passkeys.most = 1
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    expect(testId(w, 'passkeys-most').text()).toBe(
      'You have 1 passkeys, the most an account can have.',
    )
    expect(testId(w, 'passkeys-add').exists()).toBe(false)
  })

  it('waits for the address to be confirmed', async () => {
    const { s, cloud, show } = await signedIn()
    s.signIn.unconfirmed = true
    await cloud.refreshAccount()
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    expect(testId(w, 'passkeys').text()).toContain(
      'Confirm your email first, then you can add a passkey.',
    )
    expect(testId(w, 'passkeys-add').attributes('disabled')).toBeDefined()
  })
})

describe('two-step sign-in with a passkey', () => {
  it('says a passkey works as the second step, and turns it off with one', async () => {
    const a = app({ held: true })
    a.s.signIn.twoStep = true
    await a.cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await a.cloud.refreshAccount()
    const w = a.show(TwoStepSettings)
    await flushPromises()
    expect(testId(w, 'two-step-passkeys').text()).toContain('1 passkey · iCloud Keychain')
    await testId(w, 'two-step-turn-off').trigger('click')
    await flushPromises()
    // A closed sheet says nothing, and the code is still there.
    a.fake.refuse = 'notAllowed'
    await testId(w, 'two-step-passkey-go').trigger('click')
    await flushPromises()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(testId(w, 'two-step-code-instead').exists()).toBe(true)
    await testId(w, 'two-step-passkey-go').trigger('click')
    await flushPromises()
    expect(a.s.signIn.twoStep).toBe(false)
  })

  it('leaves the code when the account no longer holds a passkey', async () => {
    const a = app({ held: true })
    a.s.signIn.twoStep = true
    await a.cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await a.cloud.refreshAccount()
    const w = a.show(TwoStepSettings)
    await flushPromises()
    await testId(w, 'two-step-turn-off').trigger('click')
    await flushPromises()
    a.s.passkeys.list = []
    await testId(w, 'two-step-passkey-go').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-passkey-go').exists()).toBe(false)
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(document.activeElement).toBe(testId(w, 'two-step-code').element)
    expect(a.s.signIn.twoStep).toBe(true)
  })
})

describe('the Sign-in island’s dialogs', () => {
  async function signedIn(o: Parameters<typeof app>[0] = {}, twoStep = false) {
    const a = app(o)
    a.s.signIn.twoStep = twoStep
    await a.cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await a.cloud.refreshAccount()
    return a
  }

  it('turns two-step on in three steps: the scan, the code, then the codes on a slip', async () => {
    const { s, show } = await signedIn()
    const w = show(TwoStepSettings)
    await flushPromises()
    await testId(w, 'two-step-turn-on').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-steps').text()).toBe('Step 1 of 3')
    // The key waits behind "Can't scan?".
    expect(testId(w, 'two-step-secret').exists()).toBe(false)
    expect(testId(w, 'two-step-show-key').text()).toBe('Can’t scan? Show the key')
    await testId(w, 'two-step-next').trigger('click')
    await flushPromises()
    // A wrong code is said, and the sixth digit of the right one turns it on.
    await testId(w, 'two-step-code').setValue('000000')
    await flushPromises()
    expect(testId(w, 'two-step-error').text()).toBe(
      'That is not the code. Check the app and try again.',
    )
    await testId(w, 'two-step-code').setValue('111222')
    await flushPromises()
    expect(s.signIn.twoStep).toBe(true)
    expect(testId(w, 'two-step').text()).toContain('Step 3 of 3')
    expect(testId(w, 'two-step-codes').text()).toContain('Shiro · recovery codes')
    expect(testId(w, 'two-step-codes').text()).toContain('aaaaa-bbbbb')
    expect(testId(w, 'two-step-saved').attributes('disabled')).toBeDefined()
    await testId(w, 'two-step-saved-box').setValue(true)
    await testId(w, 'two-step-saved').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-codes').exists()).toBe(false)
    expect(testId(w, 'two-step-turn-off').attributes('aria-checked')).toBe('true')
  })

  it('asks no proof a moment after one was given, and asks again once Shiro Cloud does', async () => {
    const { s, show } = await signedIn({ held: false }, true)
    s.signIn.sessionProven = true
    const w = show(TwoStepSettings)
    await flushPromises()
    await testId(w, 'two-step-renew').trigger('click')
    await flushPromises()
    // Only to confirm: no code, no passkey.
    expect(testId(w, 'two-step-code').exists()).toBe(false)
    expect(testId(w, 'two-step').text()).toContain('Your old recovery codes stop working.')
    await testId(w, 'two-step-confirm').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-codes').exists()).toBe(true)
    await testId(w, 'two-step-saved-box').setValue(true)
    await testId(w, 'two-step-saved').trigger('click')
    await flushPromises()

    // The window closed on the server: the step asks for the code after all.
    s.signIn.sessionProven = false
    await testId(w, 'two-step-turn-off').trigger('click')
    await flushPromises()
    await testId(w, 'two-step-confirm').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-code').exists()).toBe(true)
    expect(testId(w, 'two-step-error').exists()).toBe(false)
    expect(s.signIn.twoStep).toBe(true)
    await testId(w, 'two-step-code').setValue('111222')
    await w.find('.two-step-dialog form').trigger('submit')
    await flushPromises()
    expect(s.signIn.twoStep).toBe(false)
  })

  it('adds a passkey with no proof a moment after one was given, the sheet on its own press', async () => {
    const { s, fake, show } = await signedIn()
    s.signIn.sessionProven = true
    const w = show(PasskeySettings, { open: true })
    await flushPromises()
    await testId(w, 'passkeys-add').trigger('click')
    await flushPromises()
    expect(s.passkeys.emailed).toBe(false)
    expect(testId(w, 'passkeys-code').exists()).toBe(false)
    expect(fake.calls).toEqual([])
    await testId(w, 'passkeys-create').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['create'])
    expect(testId(w, 'passkey-name-input').exists()).toBe(true)
  })
})
