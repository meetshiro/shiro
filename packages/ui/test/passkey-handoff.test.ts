import { CloudError } from '@shiro/core'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createHash } from 'node:crypto'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import {
  HANDOFF_MS,
  handoffChallenge,
  handoffPair,
  loopbackHandoff,
  loopbackReturn,
  tellExtension,
} from '../src/cloud/handoff'
import SignInPanel from '../src/components/settings/SignInPanel.vue'
import { createShiroI18n } from '../src/i18n'
import PasskeyHandoffView from '../src/views/PasskeyHandoffView.vue'
import { fakeHandoff, fakePasskeys, memorySecrets, server } from './cloud-server'

// A passkey handed to the system browser, for an app whose own origin can never use Shiro's RP ID
// (the desktop app, the extension): the app's side, Shiro Cloud's four routes as the stand-in
// answers them, the sign-in panel, and the web app's page that runs the passkey.

const mounted: VueWrapper[] = []
beforeEach(() => localStorage.clear())
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const PASSKEY = {
  id: 'pk0',
  credentialId: 'cred-1',
  name: 'iCloud Keychain',
  synced: true,
  createdAt: '2026-11-01T00:00:00Z',
  createdOn: 'web' as const,
  lastUsedAt: null,
}

/** The app that hands passkeys over (the desktop app), and the web app's page in the browser. */
function setup(o: { back?: { loopback: string } | { extension: string } } = {}) {
  const s = server()
  s.passkeys.list.push({ ...PASSKEY })
  const { host, fake } = fakeHandoff(o.back)
  const secrets = memorySecrets()
  const app = new Cloud({
    device: 'Shiro for desktop',
    fetch: s.fetch,
    persist: false,
    secrets,
    passkeyHandoff: host,
  })
  const keys = fakePasskeys()
  const page = new Cloud({
    device: 'Shiro on the web',
    fetch: s.fetch,
    persist: false,
    passkeys: keys.runner,
  })
  /** The page in the browser: the handoff's options, the passkey, and the code it hands back. */
  async function browser(id: string) {
    await page.checkPasskeys()
    const o = await page.handoffOptions(id)
    if ('state' in o) throw new Error('over')
    const r = await page.assertHandoff(id, o.options)
    if (r.state !== 'ok') throw new Error(r.state)
    return r.code
  }
  const idOf = (url: string | undefined) => url?.split('/').at(-1) ?? ''
  return { s, app, page, fake, keys, secrets, browser, idOf }
}

describe('the verifier and its challenge', () => {
  it('is 32 random bytes and their SHA-256, both in base64url', async () => {
    const { verifier, challenge } = await handoffPair()
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(Buffer.from(verifier, 'base64url')).toHaveLength(32)
    expect(challenge).toBe(createHash('sha256').update(verifier).digest('base64url'))
    expect((await handoffPair()).verifier).not.toBe(verifier)
    // RFC 7636's own example.
    expect(await handoffChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(
      'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    )
  })
})

describe('Shiro Cloud’s handoff routes, as the stand-in answers them', () => {
  async function started(s: ReturnType<typeof server>, verifier = 'v'.repeat(43)) {
    const api = new Cloud({ device: 'Shiro for desktop', fetch: s.fetch, persist: false }).api
    const h = await api.startPasskeyHandoff({
      device: 'Shiro for desktop',
      challenge: createHash('sha256').update(verifier).digest('base64url'),
      for: 'sign-in',
      back: { loopback: 'http://127.0.0.1:5123/callback' },
    })
    if ('state' in h) throw new Error('expired')
    const page = new Cloud({ device: 'Web', fetch: s.fetch, persist: false }).api
    const r = await page.assertPasskeyHandoff(h.id, {
      id: 'cred-1',
      rawId: 'cred-1',
      type: 'public-key',
      response: { clientDataJSON: 'cd', authenticatorData: 'ad', signature: 'sig' },
      clientExtensionResults: {},
    })
    if (r.state !== 'ok') throw new Error(r.state)
    return { api, id: h.id, code: r.code, verifier }
  }

  it('takes the code once, and only with the verifier', async () => {
    const s = server()
    s.passkeys.list.push({ ...PASSKEY })
    const { api, id, code, verifier } = await started(s)
    expect(await api.finishPasskeyHandoff(id, code, verifier)).toMatchObject({ state: 'done' })
    // Used: over.
    expect(await api.finishPasskeyHandoff(id, code, verifier)).toEqual({ state: 'expired' })
  })

  it('refuses a wrong verifier or a wrong code, and the handoff is over after either', async () => {
    const s = server()
    s.passkeys.list.push({ ...PASSKEY })
    const one = await started(s)
    const e = await one.api.finishPasskeyHandoff(one.id, one.code, 'w'.repeat(43)).catch((e) => e)
    expect(e).toMatchObject({ status: 400, code: 'handoff' })
    expect(await one.api.finishPasskeyHandoff(one.id, one.code, one.verifier)).toEqual({
      state: 'expired',
    })
    const two = await started(s)
    const f = await two.api
      .finishPasskeyHandoff(two.id, 'not-the-code', two.verifier)
      .catch((e) => e)
    expect(f).toMatchObject({ status: 400, code: 'handoff' })
    expect(await two.api.finishPasskeyHandoff(two.id, two.code, two.verifier)).toEqual({
      state: 'expired',
    })
  })

  it('ends a handoff after its minutes, and gives its options and its code only once', async () => {
    const s = server()
    s.passkeys.list.push({ ...PASSKEY })
    const { api, id } = await started(s)
    // The code was given: the page cannot ask again.
    expect(await api.passkeyHandoffOptions(id)).toEqual({ state: 'expired' })
    s.handoffs.minutes = 0
    const late = await api.startPasskeyHandoff({
      device: 'Shiro for desktop',
      challenge: 'c'.repeat(43),
      for: 'sign-in',
      back: { loopback: 'http://127.0.0.1:5123/callback' },
    })
    expect(await api.passkeyHandoffOptions('id' in late ? late.id : '')).toEqual({
      state: 'expired',
    })
  })

  it('answers expired for a second step no sign-in waits for, and refuses what it does not take', async () => {
    const s = server()
    const api = new Cloud({ device: 'Shiro for desktop', fetch: s.fetch, persist: false }).api
    const base = {
      device: 'Shiro for desktop',
      challenge: 'c'.repeat(43),
      back: { loopback: 'http://127.0.0.1:5123/callback' },
    }
    expect(await api.startPasskeyHandoff({ ...base, for: 'second', request: 'r1' })).toEqual({
      state: 'expired',
    })
    const away = await api
      .startPasskeyHandoff({ ...base, for: 'sign-in', back: { loopback: 'https://evil.example/' } })
      .catch((e) => e)
    expect(away).toMatchObject({ status: 400, code: 'handoff' })
    const stranger = await api
      .startPasskeyHandoff({ ...base, for: 'sign-in', back: { extension: 'ext-other' } })
      .catch((e) => e)
    expect(stranger).toMatchObject({ status: 403, code: 'extension' })
  })
})

describe('signing in by handoff', () => {
  it('opens the page, waits for its answer, and ends signed in as every sign-in does', async () => {
    const { s, app, fake, secrets, browser, idOf } = setup()
    const signing = app.signInByHandoff()
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    expect(fake.opened[0]).toBe('https://app.meetshiro.com/#/passkey/h1')
    const id = idOf(fake.opened[0])
    fake.answer({ h: id, code: await browser(id) })
    const a = await signing
    expect(a).toMatchObject({ email: 'ines@example.com' })
    expect(app.signedIn).toBe(true)
    expect(await secrets.get('shiro.session')).toBe('tok')
    // What the app sent: its name, the challenge of a verifier it kept, and its way back.
    const start = s.handoffs.list.get(id)!
    expect(start).toMatchObject({
      device: 'Shiro for desktop',
      for: 'sign-in',
      back: { loopback: 'http://127.0.0.1:5123/callback' },
      over: true,
    })
    expect(s.calls.filter((c) => c.includes('/handoff'))).toEqual([
      'POST /auth/passkey/handoff',
      'POST /auth/passkey/handoff/options',
      'POST /auth/passkey/handoff/assert',
      'POST /auth/passkey/handoff/finish',
    ])
    // The host stopped listening once the answer came.
    expect(fake.cancels).toBe(1)
  })

  it('ignores an answer for another handoff, and goes on waiting for its own', async () => {
    const { s, app, fake } = setup()
    let settled = false
    const signing = app.signInByHandoff().finally(() => (settled = true))
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    fake.answer({ h: 'h-someone-else', code: 'code-of-theirs' })
    await flushPromises()
    expect(settled).toBe(false)
    expect(s.calls).not.toContain('POST /auth/passkey/handoff/finish')
    // The host's answer was spent on the stranger's: this one waits until it is stopped.
    app.cancelHandoff()
    expect(await signing).toBeNull()
    expect(app.signedIn).toBe(false)
  })

  it('is cancelled, and a second press replaces the one waiting', async () => {
    const { app, fake } = setup()
    const first = app.signInByHandoff()
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    const second = app.signInByHandoff()
    expect(await first).toBeNull()
    await vi.waitFor(() => expect(fake.opened).toHaveLength(2))
    expect(fake.cancels).toBe(1)
    app.cancelHandoff()
    expect(await second).toBeNull()
    expect(fake.cancels).toBe(2)
  })

  it('stops waiting after five minutes, saying nothing', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const { app, fake } = setup()
    let settled: unknown = false
    const signing = app.signInByHandoff()
    signing.then(
      (r) => (settled = { r }),
      (e) => (settled = { e }),
    )
    // Waiting for the page to open moves the clock a little: a second short of the end, it waits.
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(HANDOFF_MS - 1000)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(await signing).toBeNull()
    expect(fake.cancels).toBe(1)
  })

  it('throws not_set_up where Shiro Cloud takes no passkeys, and opens nothing', async () => {
    const { s, app, fake } = setup()
    s.passkeys.rpId = undefined
    const e = await app.signInByHandoff().catch((e) => e)
    expect(e).toBeInstanceOf(CloudError)
    expect(e).toMatchObject({ status: 503, code: 'not_set_up' })
    expect(fake.opened).toEqual([])
    expect(fake.cancels).toBe(1)
  })

  it('takes the second step by handoff, for the sign-in that waits for it', async () => {
    const { s, app, fake, browser, idOf } = setup()
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    void app.signIn('email', { email: 'ines@example.com', locale: 'en' })
    await vi.waitFor(() => expect(app.pendingSignIn).not.toBeNull())
    expect(await app.signInWithCode('654321')).toBe('second')
    expect(app.state.secondPasskey).toBe(true)
    const stepping = app.secondStepByHandoff()
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    const id = idOf(fake.opened[0])
    expect(s.handoffs.list.get(id)).toMatchObject({ for: 'second', request: 'r1' })
    fake.answer({ h: id, code: await browser(id) })
    expect(await stepping).toMatchObject({ email: 'ines@example.com' })
    expect(app.signedIn).toBe(true)
    expect(app.state.secondStep).toBe(false)
    expect(app.pendingSignIn).toBeNull()
    app.forgetSignIn()
  })

  it('is never offered by a host that runs passkeys itself', async () => {
    const s = server()
    const { host, fake } = fakeHandoff()
    const both = new Cloud({
      device: 'Test',
      fetch: s.fetch,
      persist: false,
      passkeys: fakePasskeys().runner,
      passkeyHandoff: host,
    })
    expect(both.passkeyHandoff).toBe(false)
    await expect(both.signInByHandoff()).rejects.toThrow()
    expect(fake.starts).toBe(0)
    const none = new Cloud({ device: 'Test', fetch: s.fetch, persist: false })
    expect(none.passkeyHandoff).toBe(false)
  })

  it('builds the desktop app’s host on its loopback address for a connector’s sign-in', async () => {
    let answer!: (q: Record<string, string>) => void
    const opened: string[] = []
    let stopped = 0
    const host = loopbackHandoff({
      start: async () => ({
        redirect: 'http://127.0.0.1:5123/callback',
        open: (url) => void opened.push(url),
        result: new Promise((r) => (answer = r)),
        cancel: () => void stopped++,
      }),
    })
    const way = await host.start()
    expect(way.back).toEqual({ loopback: 'http://127.0.0.1:5123/callback' })
    way.open('https://app.meetshiro.com/#/passkey/h1')
    expect(opened).toEqual(['https://app.meetshiro.com/#/passkey/h1'])
    answer({ h: 'h1', code: 'c1', extra: 'x' })
    expect(await way.result).toEqual({ h: 'h1', code: 'c1' })
    way.cancel?.()
    expect(stopped).toBe(1)
  })
})

// ---------------------------------------------------------------------------------- the screens

function show(c: Parameters<typeof mount>[0], cloud: Cloud, props: Record<string, unknown> = {}) {
  const backend = withCloud(new MemoryBackend({ projects: {} }), cloud)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
  const w = mount(c, {
    props,
    attachTo: document.body,
    global: {
      plugins: [createPinia(), createShiroI18n('en'), router],
      provide: { [BackendKey]: backend },
      stubs: { SnowPond: true },
    },
  })
  mounted.push(w as VueWrapper)
  return w
}
const testId = (w: VueWrapper, id: string) => w.find(`[data-testid="${id}"]`)

describe('the sign-in panel of an app that hands passkeys over', () => {
  it('shows the button without asking Shiro Cloud, and makes the first request on the press', async () => {
    const { s, app, fake, browser, idOf } = setup()
    const w = show(SignInPanel, app)
    await flushPromises()
    expect(testId(w, 'sign-in-passkey').text()).toBe('Sign in with a passkey')
    // No autofill for passkeys this app cannot run, and nothing asked of anyone.
    expect(testId(w, 'sign-in-email').attributes('autocomplete')).toBe('email')
    expect(s.calls).toEqual([])
    await testId(w, 'sign-in-passkey').trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    expect(s.calls).toEqual(['POST /auth/passkey/handoff'])
    // The wait, in the provider's words.
    const waiting = testId(w, 'sign-in-waiting')
    expect(waiting.text()).toContain('Finish signing in in your browser')
    expect(waiting.text()).toContain('Shiro signs you in here once you finish on that page.')
    const id = idOf(fake.opened[0])
    fake.answer({ h: id, code: await browser(id) })
    await vi.waitFor(() => expect(app.signedIn).toBe(true))
    await flushPromises()
    expect(testId(w, 'sign-in-error').exists()).toBe(false)
  })

  it('goes back to the form on Cancel, and when the panel goes the wait stops', async () => {
    const { app, fake } = setup()
    const w = show(SignInPanel, app)
    await flushPromises()
    await testId(w, 'sign-in-passkey').trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    await testId(w, 'sign-in-cancel').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-waiting').exists()).toBe(false)
    expect(testId(w, 'sign-in-passkey').exists()).toBe(true)
    expect(fake.cancels).toBe(1)
    expect(testId(w, 'sign-in-error').exists()).toBe(false)

    await testId(w, 'sign-in-passkey').trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(2))
    w.unmount()
    mounted.splice(mounted.indexOf(w as VueWrapper), 1)
    await flushPromises()
    expect(fake.cancels).toBe(2)
  })

  it('says nothing when the wait runs out, and says quietly that the service has no passkeys', async () => {
    const { s, app, fake } = setup()
    const w = show(SignInPanel, app)
    await flushPromises()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await testId(w, 'sign-in-passkey').trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(HANDOFF_MS)
    await flushPromises()
    expect(testId(w, 'sign-in-waiting').exists()).toBe(false)
    expect(testId(w, 'sign-in-error').exists()).toBe(false)
    vi.useRealTimers()

    s.passkeys.rpId = undefined
    await testId(w, 'sign-in-passkey').trigger('click')
    await flushPromises()
    await vi.waitFor(() =>
      expect(testId(w, 'sign-in-error').text()).toBe('Passkeys are not available on this service.'),
    )
    expect(testId(w, 'sign-in-waiting').exists()).toBe(false)
  })

  it('asks for the code first, the passkey handed to the browser a link under it', async () => {
    const { s, app, fake, browser, idOf } = setup()
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    const w = show(SignInPanel, app)
    await flushPromises()
    await testId(w, 'sign-in-email').setValue('ines@example.com')
    await w.find('form.signin').trigger('submit')
    await flushPromises()
    await testId(w, 'sign-in-code-open').trigger('click')
    await testId(w, 'sign-in-code-input').setValue('654321')
    await flushPromises()
    const button = testId(w, 'sign-in-second-passkey')
    expect(button.text()).toBe('Use a passkey instead')
    expect(document.activeElement).toBe(testId(w, 'sign-in-second-input').element)
    expect(w.find('[data-testid="sign-in-second-form"] label').text()).toBe('Code')
    expect(s.calls.filter((c) => c.includes('/handoff'))).toEqual([])
    await button.trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    await flushPromises()
    expect(testId(w, 'sign-in-second-browser').text()).toBe('Finish signing in in your browser')
    // Cancel: the code is still there, and still works; a press starts the handoff afresh.
    await testId(w, 'sign-in-second-browser-cancel').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-second-browser').exists()).toBe(false)
    expect(fake.cancels).toBe(1)
    await testId(w, 'sign-in-second-passkey').trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(2))
    const id = idOf(fake.opened[1])
    fake.answer({ h: id, code: await browser(id) })
    await vi.waitFor(() => expect(app.signedIn).toBe(true))
  })

  it('offers the handoff, then the recovery code, for two-step sign-in by passkeys alone', async () => {
    const { s, app } = setup()
    s.signIn.twoStep = true
    s.signIn.authenticator = false
    s.signIn.pollsToWait = Infinity
    const w = show(SignInPanel, app)
    await flushPromises()
    await testId(w, 'sign-in-email').setValue('ines@example.com')
    await w.find('form.signin').trigger('submit')
    await flushPromises()
    await testId(w, 'sign-in-code-open').trigger('click')
    await testId(w, 'sign-in-code-input').setValue('654321')
    await flushPromises()
    expect(testId(w, 'sign-in-second-passkey').text()).toBe('Use a passkey')
    expect(testId(w, 'sign-in-second-form').exists()).toBe(false)
    await testId(w, 'sign-in-second-recovery').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="sign-in-second-form"] label').text()).toBe('Recovery code')
    expect(testId(w, 'sign-in-waiting').text()).not.toContain('can’t use one yet')
  })

  it('typing the code stops the passkey waiting in the browser', async () => {
    const { s, app, fake } = setup()
    s.signIn.twoStep = true
    s.signIn.pollsToWait = Infinity
    const w = show(SignInPanel, app)
    await flushPromises()
    await testId(w, 'sign-in-email').setValue('ines@example.com')
    await w.find('form.signin').trigger('submit')
    await flushPromises()
    await testId(w, 'sign-in-code-open').trigger('click')
    await testId(w, 'sign-in-code-input').setValue('654321')
    await flushPromises()
    await testId(w, 'sign-in-second-passkey').trigger('click')
    await vi.waitFor(() => expect(fake.opened).toHaveLength(1))
    await testId(w, 'sign-in-second-input').setValue('111222')
    await vi.waitFor(() => expect(app.signedIn).toBe(true))
    expect(fake.cancels).toBe(1)
  })
})

describe('the web app’s page for a handoff', () => {
  /** The page in this browser, for a handoff an app started (`back` as the app named it). */
  async function opened(
    o: {
      back?: { loopback: string } | { extension: string }
      passkeys?: boolean
      fetch?: (s: ReturnType<typeof server>) => typeof fetch
    } = {},
  ) {
    const s = server()
    s.passkeys.list.push({ ...PASSKEY })
    const api = new Cloud({ device: 'App', fetch: s.fetch, persist: false }).api
    const h = await api.startPasskeyHandoff({
      device: 'Shiro for desktop',
      challenge: createHash('sha256').update('v'.repeat(43)).digest('base64url'),
      for: 'sign-in',
      back: o.back ?? { loopback: 'http://127.0.0.1:5123/callback' },
    })
    const id = 'id' in h ? h.id : ''
    const keys = fakePasskeys()
    const cloud = new Cloud({
      device: 'Shiro on the web',
      fetch: o.fetch?.(s) ?? s.fetch,
      persist: false,
      secrets: memorySecrets(),
      ...(o.passkeys === false ? {} : { passkeys: keys.runner }),
    })
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    const w = show(PasskeyHandoffView, cloud, { id })
    await flushPromises()
    return { s, api, id, w, keys, cloud, assign }
  }

  it('names the app that asked, and runs the passkey only on a press', async () => {
    const { w, keys } = await opened()
    expect(testId(w, 'handoff-app').text()).toBe('Signing in to Shiro for desktop')
    expect(testId(w, 'handoff-only').text()).toBe(
      'Continue only if you just asked for this in Shiro for desktop. If you didn’t, close this page.',
    )
    expect(keys.fake.calls).toEqual([])
  })

  it('takes this tab to the app’s address on this computer with the code, never showing it', async () => {
    const { s, w, id, assign, cloud, api } = await opened()
    await testId(w, 'handoff-passkey').trigger('click')
    await flushPromises()
    const code = s.handoffs.list.get(id)!.code!
    expect(assign).toHaveBeenCalledTimes(1)
    const to = new URL(assign.mock.calls[0]![0] as string)
    expect(`${to.origin}${to.pathname}`).toBe('http://127.0.0.1:5123/callback')
    expect(to.searchParams.get('h')).toBe(id)
    expect(to.searchParams.get('code')).toBe(code)
    expect(testId(w, 'handoff-back').text()).toBe('Going back to Shiro for desktop…')
    expect(document.body.innerHTML).not.toContain(code)
    // Nobody was signed in here: only the app that holds the verifier can use the code.
    expect(cloud.signedIn).toBe(false)
    expect(await api.finishPasskeyHandoff(id, code, 'v'.repeat(43))).toMatchObject({
      state: 'done',
    })
  })

  it('hands the code to the extension by a message, then says to go back', async () => {
    const sent: unknown[] = []
    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage: (id: string, message: unknown, answer: (r: unknown) => void) => {
          sent.push([id, message])
          answer({ ok: true })
        },
      },
    })
    const { s, w, id } = await opened({ back: { extension: 'ext-shiro' } })
    await testId(w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(sent).toEqual([
      ['ext-shiro', { shiroPasskey: { h: id, code: s.handoffs.list.get(id)!.code } }],
    ])
    expect(testId(w, 'handoff-done').text()).toBe('Done. Go back to Shiro.')
  })

  it('says the extension could not be reached when the browser cannot send to it, or it does not answer', async () => {
    const lost = await opened({ back: { extension: 'ext-shiro' } })
    await testId(lost.w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(testId(lost.w, 'handoff-error').text()).toBe(
      'The extension could not be reached. Check that it is turned on, then start again from it.',
    )
    const runtime = {
      lastError: undefined as unknown,
      sendMessage(_id: string, _m: unknown, answer: (r: unknown) => void) {
        runtime.lastError = { message: 'Receiving end does not exist.' }
        answer(undefined)
      },
    }
    expect(await tellExtension('ext-shiro', { h: 'h1', code: 'c' }, runtime)).toBe(false)
  })

  it('says a handoff that is over, a passkey Shiro does not know, and one that did not verify', async () => {
    const over = await opened()
    expect(testId(over.w, 'handoff-error').exists()).toBe(false)
    over.s.handoffs.list.get(over.id)!.over = true
    await testId(over.w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(testId(over.w, 'handoff-error').text()).toBe(
      'This request is over. Start again in the app.',
    )
    expect(testId(over.w, 'handoff-passkey').exists()).toBe(false)

    const { w, keys, assign } = await opened()
    // A closed sheet says nothing.
    keys.fake.refuse = 'notAllowed'
    await testId(w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'handoff-error').exists()).toBe(false)
    keys.fake.use = 'cred-removed'
    await testId(w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'handoff-error').text()).toBe(
      'Shiro doesn’t know this passkey. It may have been removed. Try another one.',
    )
    expect(keys.fake.signals).toEqual([
      { kind: 'unknown', rpId: 'localhost', credentialId: 'cred-removed' },
    ])
    keys.fake.use = 'cred-1'
    keys.fake.signature = 'bad'
    await testId(w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'handoff-error').text()).toBe(
      'That didn’t work. Try again, or sign in with your email.',
    )
    expect(assign).not.toHaveBeenCalled()
  })

  it('says a handoff is over when it is opened late', async () => {
    const s = server()
    const keys = fakePasskeys()
    const cloud = new Cloud({
      device: 'Web',
      fetch: s.fetch,
      persist: false,
      passkeys: keys.runner,
    })
    const w = show(PasskeyHandoffView, cloud, { id: 'h-gone' })
    await flushPromises()
    expect(testId(w, 'handoff-error').text()).toBe('This request is over. Start again in the app.')
    expect(testId(w, 'handoff-passkey').exists()).toBe(false)
  })

  it('never goes to an address that is not this computer’s, whatever Shiro Cloud said', async () => {
    const { w, assign } = await opened({
      fetch: (s) =>
        (async (url: string, init?: RequestInit) => {
          const r = await s.fetch(url, init)
          if (!url.endsWith('/handoff/assert')) return r
          const b = (await r.json()) as { code: string }
          return Response.json({
            state: 'ok',
            code: b.code,
            back: { loopback: 'http://192.168.1.20:5123/callback' },
          })
        }) as typeof fetch,
    })
    await testId(w, 'handoff-passkey').trigger('click')
    await flushPromises()
    expect(assign).not.toHaveBeenCalled()
    expect(testId(w, 'handoff-error').text()).toBe(
      'This page could not hand the sign-in back to the app. Start again in the app.',
    )
    const answer = { h: 'h1', code: 'c' }
    expect(loopbackReturn('http://127.0.0.1:5123/callback', answer)).toBe(
      'http://127.0.0.1:5123/callback?h=h1&code=c',
    )
    expect(loopbackReturn('http://localhost:5123/callback?x=1', answer)).toBe(
      'http://localhost:5123/callback?x=1&h=h1&code=c',
    )
    expect(loopbackReturn('http://[::1]:5123/', answer)).toBe('http://[::1]:5123/?h=h1&code=c')
    for (const away of [
      'https://127.0.0.1:5123/callback',
      'http://127.0.0.1/callback',
      'http://127.0.0.1.evil.example:5123/',
      'http://localhost.evil.example:5123/',
      'http://user:pass@127.0.0.1:5123/',
      'http://192.168.1.20:5123/',
      'javascript:alert(1)',
      'not an address',
    ])
      expect(loopbackReturn(away, answer)).toBeNull()
  })

  it('says it cannot run passkeys where they do not show, and asks nothing', async () => {
    const { s, w, keys } = await opened({ passkeys: false })
    expect(testId(w, 'handoff-unavailable').text()).toBe('Passkeys can’t be used on this page.')
    expect(s.calls.filter((c) => c.includes('/handoff/options'))).toEqual([])
    expect(keys.fake.calls).toEqual([])
  })
})
