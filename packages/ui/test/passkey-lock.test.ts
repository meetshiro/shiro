import { defineComponent, h } from 'vue'
import { CloudError } from '@shiro/core'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import PasskeySettings from '../src/components/settings/PasskeySettings.vue'
import SignInPanel from '../src/components/settings/SignInPanel.vue'
import TwoStepSettings from '../src/components/settings/TwoStepSettings.vue'
import { createShiroI18n } from '../src/i18n'
import SignInView from '../src/views/SignInView.vue'
import { fakePasskeys, memorySecrets, server } from './cloud-server'

/** A teleport that renders where it stands: a dialog's parts are found in the wrapper. */
const inPlace = defineComponent({
  setup:
    (_, { slots }) =>
    () =>
      h('div', slots.default?.()),
})

// Passkeys as the lock: where Shiro Cloud allows it, two-step sign-in may be on with a passkey
// alone. It is turned on with one press, its second step at sign-in is then a passkey or a
// recovery code, an authenticator app can be added and removed beside it, and its last passkey
// stays until two-step sign-in is off. Where Shiro Cloud does not allow it (the setting is off by
// default), the app looks and asks exactly as before.

const mounted: VueWrapper[] = []
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  document.body.innerHTML = ''
  localStorage.clear()
})

/** The account's one passkey, `cred-1`. */
const PASSKEY = {
  id: 'pk0',
  credentialId: 'cred-1',
  name: 'iCloud Keychain',
  synced: true,
  createdAt: '2026-11-01T00:00:00Z',
  createdOn: 'web' as const,
  lastUsedAt: null,
}

/** The app as a page: Shiro Cloud in memory, with passkeys (the web) or without (the desktop). */
function app(
  o: { passkeys?: boolean; held?: boolean; lock?: boolean; base?: Backend | null } = {},
) {
  const s = server()
  s.signIn.passkeyLock = o.lock ?? true
  if (o.held !== false) s.passkeys.list.push({ ...PASSKEY })
  const { runner, fake } = fakePasskeys()
  const cloud = new Cloud({
    device: 'Test',
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
    ...(o.passkeys === false ? {} : { passkeys: runner }),
  })
  const backend = withCloud(o.base === undefined ? null : o.base, cloud)
  const pinia = createPinia()
  const i18n = createShiroI18n('en')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
  const show = async (c: Parameters<typeof mount>[0], props?: Record<string, unknown>) => {
    const w = mount(c, {
      attachTo: document.body,
      props,
      global: {
        plugins: [pinia, i18n, router],
        provide: { [BackendKey]: backend },
        stubs: { SnowPond: true, teleport: inPlace },
      },
    })
    mounted.push(w as VueWrapper)
    await flushPromises()
    return w
  }
  const signedIn = async () => {
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await cloud.refreshAccount()
  }
  return { s, cloud, fake, show, signedIn, router }
}
const testId = (w: VueWrapper, id: string) => w.find(`[data-testid="${id}"]`)
/** Signs in by email up to the second step, with the email's code. */
async function toSecondStep(w: VueWrapper) {
  await testId(w, 'sign-in-email').setValue('ines@example.com')
  await w.find('form.signin').trigger('submit')
  await flushPromises()
  await testId(w, 'sign-in-code-open').trigger('click')
  await testId(w, 'sign-in-code-input').setValue('654321')
  await flushPromises()
}

describe('passkeys as the lock, where Shiro Cloud does not allow it', () => {
  it('shows nothing new in Settings and asks nothing new', async () => {
    const off = app({ lock: false })
    await off.signedIn()
    const before = off.s.calls.length
    const w = await off.show(TwoStepSettings)
    // Off, with a passkey: the one button that turns it on with the app, as before.
    expect(testId(w, 'two-step-turn-on').attributes('aria-checked')).toBe('false')
    expect(testId(w, 'two-step').text()).toContain('Ask for a code from an authenticator app')
    expect(off.s.calls.slice(before).filter((c) => c !== 'GET /passkeys')).toEqual([
      'GET /two-step',
      'GET /auth/providers',
    ])
    // The switch goes straight to the app: no choice to make.
    await testId(w, 'two-step-turn-on').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-turn-on-passkey').exists()).toBe(false)
    expect(testId(w, 'two-step-next').exists()).toBe(true)
    w.unmount()
    mounted.splice(0)

    // On with the app, with a passkey: no row for the app, and the hint as before.
    off.s.signIn.twoStep = true
    await off.cloud.refreshAccount()
    const on = await off.show(TwoStepSettings)
    expect(testId(on, 'two-step-app-add').exists()).toBe(false)
    expect(testId(on, 'two-step-app-remove').exists()).toBe(false)
    expect(testId(on, 'two-step-app').text()).toContain('Its code also works as your second step.')
    expect(testId(on, 'two-step-on').exists()).toBe(false)
    // Shiro Cloud does not turn it on with a passkey alone.
    off.s.signIn.twoStep = false
    const refused = await off.cloud.turnOnTwoStep({ passkey: true }).catch((e) => e)
    expect(refused).toBeInstanceOf(CloudError)
    expect(refused).toMatchObject({ status: 409, code: 'not_yet' })
  })

  it('answers the status as an older server does, with neither new field', async () => {
    const { s, cloud, signedIn } = app({ lock: false })
    await signedIn()
    expect(await cloud.twoStep()).toEqual({ on: false })
    s.signIn.twoStep = true
    expect(await cloud.twoStep()).toEqual({ on: true, recoveryLeft: 10 })
  })
})

describe('turning two-step sign-in on with a passkey', () => {
  it('offers it beside the app: one press, the sheet, then the recovery codes', async () => {
    const { s, fake, signedIn, show } = app()
    await signedIn()
    const w = await show(TwoStepSettings)
    expect(testId(w, 'two-step').text()).toContain('Ask for one of your passkeys')
    // The switch asks which: the passkeys alone, or the app.
    await testId(w, 'two-step-turn-on').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-turn-on-app').text()).toBe('Use an authenticator app')
    // A sheet the writer closed says nothing, and turns nothing on.
    fake.refuse = 'notAllowed'
    await testId(w, 'two-step-turn-on-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-error').exists()).toBe(false)
    expect(s.signIn.twoStep).toBe(false)
    await testId(w, 'two-step-turn-on-passkey').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['get', 'get'])
    expect(testId(w, 'two-step-codes').text()).toContain('aaaaa-bbbbb')
    expect(s.signIn.twoStep).toBe(true)
    expect(s.signIn.authenticator).toBe(false)
    // Done waits until the codes are saved somewhere, or said to be.
    expect(testId(w, 'two-step-saved').attributes('disabled')).toBeDefined()
    await testId(w, 'two-step-saved-box').setValue(true)
    await testId(w, 'two-step-saved').trigger('click')
    await flushPromises()
    // On with the passkey alone: it says so, and offers the app.
    expect(testId(w, 'two-step-app').text()).toContain('Not set up.')
    expect(testId(w, 'two-step-app-add').exists()).toBe(true)
  })

  it('is offered once the account holds a passkey, asking again only a server that says so', async () => {
    const lock = app({ held: false })
    await lock.signedIn()
    const w = await lock.show(TwoStepSettings)
    expect(testId(w, 'two-step').text()).not.toContain('Ask for one of your passkeys')
    lock.s.passkeys.list.push({ ...PASSKEY })
    await lock.cloud.refreshAccount()
    await flushPromises()
    expect(testId(w, 'two-step').text()).toContain('Ask for one of your passkeys')
    w.unmount()
    mounted.splice(0)

    const off = app({ held: false, lock: false })
    await off.signedIn()
    await off.show(TwoStepSettings)
    off.s.passkeys.list.push({ ...PASSKEY })
    const before = off.s.calls.length
    await off.cloud.refreshAccount()
    await flushPromises()
    // The account and its passkeys (the row counts them); never the two-step status again.
    expect(off.s.calls.slice(before)).toEqual(['GET /me', 'GET /passkeys'])
  })

  it('is not offered in an app that runs no passkeys, nor without a passkey', async () => {
    const desktop = app({ passkeys: false, base: new MemoryBackend({ projects: {} }) })
    await desktop.signedIn()
    const d = await desktop.show(TwoStepSettings)
    expect(testId(d, 'two-step').text()).not.toContain('Ask for one of your passkeys')
    expect(testId(d, 'two-step-turn-on').attributes('aria-checked')).toBe('false')
    d.unmount()
    mounted.splice(0)

    const none = app({ held: false })
    await none.signedIn()
    const n = await none.show(TwoStepSettings)
    expect(testId(n, 'two-step').text()).not.toContain('Ask for one of your passkeys')
  })

  it('says what Shiro Cloud refused: no longer allowed, or a passkey that does not verify', async () => {
    const { s, fake, signedIn, show } = app()
    await signedIn()
    const w = await show(TwoStepSettings)
    await testId(w, 'two-step-turn-on').trigger('click')
    await flushPromises()
    fake.signature = 'bad'
    await testId(w, 'two-step-turn-on-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-error').text()).toBe('That didn’t work. Try again.')
    fake.signature = 'sig'
    // The setting turned off meanwhile: said, and the button goes with the status.
    s.signIn.passkeyLock = false
    await testId(w, 'two-step-turn-on-passkey').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-error').text()).toBe(
      'Two-step sign-in with a passkey alone is not available yet. Use an authenticator app.',
    )
    expect(testId(w, 'two-step-turn-on-passkey').exists()).toBe(false)
    expect(testId(w, 'two-step').text()).not.toContain('Ask for one of your passkeys')
    expect(s.signIn.twoStep).toBe(false)
  })
})

describe('on with a passkey alone, in Settings', () => {
  async function onByPasskey(o: Parameters<typeof app>[0] = {}) {
    const a = app(o)
    a.s.signIn.twoStep = true
    a.s.signIn.authenticator = false
    await a.signedIn()
    return a
  }

  it('adds the app after the second step, then its code', async () => {
    const { s, fake, show } = await onByPasskey()
    const w = await show(TwoStepSettings)
    expect(testId(w, 'two-step-on').exists()).toBe(false)
    await testId(w, 'two-step-app-add').trigger('click')
    await flushPromises()
    // A passkey first, a code under a link.
    expect(testId(w, 'two-step-passkey-go').text()).toBe('Use a passkey')
    await testId(w, 'two-step-code-instead').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step').text()).toContain('One of your recovery codes')
    // A wrong recovery code is said as one.
    await testId(w, 'two-step-code').setValue('zzzzz-zzzzz')
    await w.find('.two-step-dialog form').trigger('submit')
    await flushPromises()
    expect(testId(w, 'two-step-error').text()).toBe(
      'That recovery code does not work. Check it, or try one you have not used.',
    )
    // The passkey, then the app's key (behind "Can't scan?") and its code, in two steps.
    await testId(w, 'two-step-passkey-instead').trigger('click')
    await flushPromises()
    await testId(w, 'two-step-passkey-go').trigger('click')
    await flushPromises()
    expect(fake.calls).toEqual(['get'])
    expect(testId(w, 'two-step-steps').text()).toBe('Step 1 of 2')
    expect(testId(w, 'two-step-secret').exists()).toBe(false)
    await testId(w, 'two-step-show-key').trigger('click')
    expect(testId(w, 'two-step-secret').text()).toBe('JBSW Y3DP EHPK 3PXP')
    await testId(w, 'two-step-next').trigger('click')
    await flushPromises()
    // The sixth digit adds it: no button.
    await testId(w, 'two-step-code').setValue('111222')
    await flushPromises()
    expect(s.signIn.authenticator).toBe(true)
    // An app added to passkeys gives no new codes: the dialog is done.
    expect(testId(w, 'two-step-codes').exists()).toBe(false)
    expect(testId(w, 'two-step-next').exists()).toBe(false)
    // On with both: the app can be removed, the passkeys keeping it on.
    expect(testId(w, 'two-step-app').text()).toContain('Its code also works as your second step.')
    expect(testId(w, 'two-step-app-remove').exists()).toBe(true)
  })

  it('adds the app with a recovery code in an app that runs no passkeys', async () => {
    const { s, show } = await onByPasskey({
      passkeys: false,
      base: new MemoryBackend({ projects: {} }),
    })
    const w = await show(TwoStepSettings)
    await testId(w, 'two-step-app-add').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-passkey-go').exists()).toBe(false)
    await testId(w, 'two-step-code').setValue('aaaaa-bbbbb')
    await w.find('.two-step-dialog form').trigger('submit')
    await flushPromises()
    await testId(w, 'two-step-next').trigger('click')
    await flushPromises()
    await testId(w, 'two-step-code').setValue('111222')
    await flushPromises()
    expect(s.signIn.authenticator).toBe(true)
  })

  it('removes the app while the passkeys keep it on', async () => {
    const { s, show } = await onByPasskey()
    s.signIn.authenticator = true
    const w = await show(TwoStepSettings)
    await testId(w, 'two-step-app-remove').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step').text()).toContain('Remove the authenticator app')
    await testId(w, 'two-step-code-instead').trigger('click')
    await flushPromises()
    await testId(w, 'two-step-code').setValue('111222')
    await w.find('.two-step-dialog form').trigger('submit')
    await flushPromises()
    expect(s.signIn.authenticator).toBe(false)
    expect(s.signIn.twoStep).toBe(true)
    expect(testId(w, 'two-step-app-add').exists()).toBe(true)
  })

  it('turns it off and makes new codes with a passkey or a recovery code, not the app’s code', async () => {
    const { s, show } = await onByPasskey()
    const w = await show(TwoStepSettings)
    await testId(w, 'two-step-renew').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step').text()).toContain('New recovery codes')
    await testId(w, 'two-step-passkey-go').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step-codes').exists()).toBe(true)
    await testId(w, 'two-step-saved-box').setValue(true)
    await testId(w, 'two-step-saved').trigger('click')
    await flushPromises()
    await testId(w, 'two-step-turn-off').trigger('click')
    await flushPromises()
    expect(testId(w, 'two-step').text()).toContain('Turn off two-step sign-in')
    await testId(w, 'two-step-code-instead').trigger('click')
    await flushPromises()
    // There is no app: its code is no second step.
    await testId(w, 'two-step-code').setValue('111222')
    await w.find('.two-step-dialog form').trigger('submit')
    await flushPromises()
    expect(testId(w, 'two-step-error').text()).toBe(
      'That recovery code does not work. Check it, or try one you have not used.',
    )
    await testId(w, 'two-step-code').setValue('aaaaa-bbbbb')
    await w.find('.two-step-dialog form').trigger('submit')
    await flushPromises()
    expect(s.signIn.twoStep).toBe(false)
  })

  it('keeps the last passkey until two-step sign-in is off', async () => {
    const { s, show } = await onByPasskey()
    const two = await show(TwoStepSettings)
    const w = await show(PasskeySettings, { open: true })
    // Known beforehand: no Remove on its row, and the line that says why.
    expect(testId(w, 'passkey-remove').exists()).toBe(false)
    expect(testId(w, 'passkey-last').text()).toBe(
      'Two-step sign-in uses this passkey. Turn two-step sign-in off before you remove it.',
    )
    two.unmount()
    mounted.splice(mounted.indexOf(two as VueWrapper), 1)

    // Not known here (the status was never asked): Shiro Cloud refuses, and the screen says why.
    const other = await onByPasskey()
    const p = await other.show(PasskeySettings, { open: true })
    await testId(p, 'passkey-remove').trigger('click')
    await testId(p, 'passkey-remove-confirm').trigger('click')
    await flushPromises()
    expect(testId(p, 'passkeys-error').text()).toBe(
      'Two-step sign-in uses this passkey. Turn two-step sign-in off before you remove it.',
    )
    expect(other.s.passkeys.list).toHaveLength(1)
    expect(testId(p, 'passkey-remove').exists()).toBe(false)
    expect(s.passkeys.list).toHaveLength(1)
  })
})

describe('on with a passkey alone, at sign-in', () => {
  function onByPasskey(o: Parameters<typeof app>[0] = {}) {
    const a = app(o)
    a.s.signIn.twoStep = true
    a.s.signIn.authenticator = false
    a.s.signIn.pollsToWait = Infinity
    return a
  }

  it('leads with the passkey alone, a recovery code behind a link, never the authenticator’s', async () => {
    const { cloud, show } = onByPasskey()
    const w = await show(SignInPanel)
    await toSecondStep(w)
    const button = testId(w, 'sign-in-second-passkey')
    expect(button.text()).toBe('Use a passkey')
    expect(document.activeElement).toBe(button.element)
    // One button: the recovery code's field and its Continue wait behind the link.
    expect(testId(w, 'sign-in-second-form').exists()).toBe(false)
    expect(testId(w, 'sign-in-second-go').exists()).toBe(false)
    expect(w.text()).not.toContain('authenticator app')
    expect(testId(w, 'sign-in-second-app').exists()).toBe(false)
    await testId(w, 'sign-in-second-recovery').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="sign-in-second-form"] label').text()).toBe('Recovery code')
    expect(document.activeElement).toBe(testId(w, 'sign-in-second-input').element)
    expect(testId(w, 'sign-in-second-passkey').text()).toBe('Use a passkey instead')
    expect(testId(w, 'sign-in-second-app').exists()).toBe(false)
    // The recovery code, typed out.
    await testId(w, 'sign-in-second-input').setValue('aaaaa-bbbbb')
    await w.find('[data-testid="sign-in-second-form"]').trigger('submit')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })

  it('says a passkey that did not work with the recovery code beside it', async () => {
    const { cloud, fake, show } = onByPasskey()
    const w = await show(SignInPanel)
    await toSecondStep(w)
    fake.signature = 'bad'
    await testId(w, 'sign-in-second-passkey').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('That passkey did not work. Try again, or enter a recovery code.')
    fake.signature = 'sig'
    await testId(w, 'sign-in-second-passkey').trigger('click')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })

  it('asks for a recovery code in an app that runs no passkeys, and says why', async () => {
    const { s, cloud, show } = onByPasskey({
      passkeys: false,
      base: new MemoryBackend({ projects: {} }),
    })
    const w = await show(SignInPanel)
    await toSecondStep(w)
    expect(testId(w, 'sign-in-second-passkey').exists()).toBe(false)
    expect(testId(w, 'sign-in-waiting').text()).toContain(
      'Your second step is a passkey, and this app can’t use one yet.',
    )
    expect(w.find('[data-testid="sign-in-second-form"] label').text()).toBe('Recovery code')
    expect(w.text()).not.toContain('authenticator app')
    expect(document.activeElement).toBe(testId(w, 'sign-in-second-input').element)
    // The authenticator's code is no second step here.
    await testId(w, 'sign-in-second-input').setValue('111222')
    await w.find('[data-testid="sign-in-second-form"]').trigger('submit')
    await flushPromises()
    expect(w.text()).toContain(
      'That recovery code does not work. Check it, or try one you have not used.',
    )
    await testId(w, 'sign-in-second-input').setValue('aaaaa-bbbbb')
    await w.find('[data-testid="sign-in-second-form"]').trigger('submit')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
    expect(s.calls).not.toContain('POST /auth/sign-in/second/options')
  })

  it('asks the same of the email’s link opened in another browser', async () => {
    const { cloud, router, show } = onByPasskey()
    await router.push('/?link=l1')
    const w = await show(SignInView)
    await testId(w, 'sign-in-here-go').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-here-passkey').text()).toBe('Use a passkey')
    expect(testId(w, 'sign-in-here-step').exists()).toBe(false)
    expect(testId(w, 'sign-in-here-go').exists()).toBe(false)
    expect(testId(w, 'sign-in-here-app').exists()).toBe(false)
    await testId(w, 'sign-in-here-recovery').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-here-passkey').text()).toBe('Use a passkey instead')
    await testId(w, 'sign-in-here-step').setValue('aaaaa-bbbbb')
    await testId(w, 'sign-in-here-go').trigger('click')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })

  it('asks for the authenticator’s code as before where there is one', async () => {
    const { s, show } = onByPasskey()
    s.signIn.authenticator = true
    const w = await show(SignInPanel)
    await toSecondStep(w)
    expect(w.find('[data-testid="sign-in-second-form"] label').text()).toBe('Code')
    expect(document.activeElement).toBe(testId(w, 'sign-in-second-input').element)
    expect(testId(w, 'sign-in-second-passkey').text()).toBe('Use a passkey instead')
    expect(testId(w, 'sign-in-second-recovery').exists()).toBe(true)
  })

  it('asks the email’s link for the code first, the passkey a link under it', async () => {
    const { s, cloud, router, show } = onByPasskey()
    s.signIn.authenticator = true
    await router.push('/?link=l1')
    const w = await show(SignInView)
    await testId(w, 'sign-in-here-go').trigger('click')
    await flushPromises()
    expect(testId(w, 'sign-in-here').text()).toContain(
      'Enter the 6-digit code from your authenticator app.',
    )
    const passkey = testId(w, 'sign-in-here-passkey')
    expect(passkey.text()).toBe('Use a passkey instead')
    expect(passkey.classes()).toContain('step-way')
    expect(testId(w, 'sign-in-here-recovery').exists()).toBe(true)
    // Its options were fetched ahead, so the press asks the browser with nothing to wait for.
    expect(s.calls.filter((c) => c === 'POST /auth/sign-in/second/options')).toHaveLength(1)
    await passkey.trigger('click')
    await flushPromises()
    expect(cloud.signedIn).toBe(true)
  })
})
