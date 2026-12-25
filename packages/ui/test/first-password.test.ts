import { CloudError } from '@shiro/core'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import { proofTriesLeft } from '../src/cloud/passkeys'
import AccountProfile from '../src/components/settings/AccountProfile.vue'
import { createShiroI18n } from '../src/i18n'
import { fakePasskeys, memorySecrets, server } from './cloud-server'

// A first password is a lasting way into the account: Shiro Cloud wants a fresh proof before it
// sets one (a passkey, the authenticator's code, or a code emailed for it), as adding a passkey
// does. The app sends the password once without one, and asks for the proof only when Shiro Cloud
// says so: a server of the release before sets it at once, and hears nothing new.

const PASSWORD = 'heron over the still pond'

const mounted: VueWrapper[] = []
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  document.body.innerHTML = ''
  localStorage.clear()
})

/** The app, Shiro Cloud in memory, signed in; with passkeys (the web) or without (the desktop). */
async function app(o: { passkeys?: boolean; held?: boolean; base?: Backend | null } = {}) {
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
    device: 'Test',
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
    ...(o.passkeys === false ? {} : { passkeys: runner }),
  })
  const signedIn = async () => {
    await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
    await cloud.refreshAccount()
  }
  const backend = withCloud(o.base === undefined ? null : o.base, cloud)
  const pinia = createPinia()
  const i18n = createShiroI18n('en')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { render: () => null } }],
  })
  const show = async () => {
    const w = mount(AccountProfile, {
      attachTo: document.body,
      global: {
        plugins: [pinia, i18n, router],
        provide: { [BackendKey]: backend },
        // The pond is painted on a canvas, which the test's page has none of.
        stubs: { SnowPond: true },
      },
    })
    mounted.push(w as VueWrapper)
    await flushPromises()
    return w
  }
  return { s, cloud, fake, show, signedIn }
}

/** The dialog is portalled out of the component: it is found in the page. */
const $ = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`)
async function type(id: string, value: string) {
  const el = $(id) as HTMLInputElement
  el.value = value
  el.dispatchEvent(new Event('input'))
  await flushPromises()
}
async function press(id: string) {
  $(id)!.click()
  await flushPromises()
}
/** Opens Add a password, types one, and presses Save. */
async function choose(w: VueWrapper, password = PASSWORD) {
  await w.find('[data-testid="account-password"]').trigger('click')
  await flushPromises()
  await type('password-new', password)
  await press('confirm')
}

describe('a first password, in the app', () => {
  it('is set with no proof on a server of the release before, which hears nothing new', async () => {
    const { s, cloud, signedIn } = await app()
    s.signIn.older = true
    await signedIn()
    const before = s.calls.length
    const a = await cloud.setPassword(PASSWORD)
    expect(a.password).toBe(true)
    expect(s.calls.slice(before)).toEqual(['POST /me/password'])
  })

  it('takes each kind of proof, and says how many tries an emailed code has left', async () => {
    // The emailed code, on an account without two-step sign-in.
    const mailed = await app()
    await mailed.signedIn()
    const refused = await mailed.cloud.setPassword(PASSWORD).catch((e) => e)
    expect(refused).toBeInstanceOf(CloudError)
    expect(refused).toMatchObject({ status: 403, code: 'proof' })
    await mailed.cloud.api.sendPasswordCode()
    const wrong = await mailed.cloud
      .setPassword(PASSWORD, undefined, { emailCode: '000000' })
      .catch((e) => e)
    expect(proofTriesLeft(wrong)).toBe(4)
    await mailed.cloud.setPassword(PASSWORD, undefined, { emailCode: '246 802' })
    expect(mailed.cloud.state.account?.password).toBe(true)

    // The authenticator's code, with two-step sign-in on; the email is refused there.
    const coded = await app()
    coded.s.signIn.twoStep = true
    await coded.signedIn()
    const two = await coded.cloud.api.sendPasswordCode().catch((e) => e)
    expect(two).toMatchObject({ status: 409, code: 'two_step' })
    await coded.cloud.setPassword(PASSWORD, undefined, { code: '111222' })
    expect(coded.s.password.value).toBe(PASSWORD)

    // One of the account's passkeys: its sheet, then the password.
    const keyed = await app({ held: true })
    await keyed.signedIn()
    await keyed.cloud.checkPasskeys()
    await keyed.cloud.setPassword(PASSWORD, undefined, { passkey: true })
    expect(keyed.fake.calls).toEqual(['get'])
    expect(keyed.s.calls).toContain('POST /passkeys/proof')
    expect(keyed.s.password.value).toBe(PASSWORD)

    // Once there is one, the email is refused: the current password is what is asked.
    const again = await mailed.cloud.api.sendPasswordCode().catch((e) => e)
    expect(again).toMatchObject({ status: 409, code: 'set' })
  })
})

describe('Settings › Profile, a first password', () => {
  it('sets it at once on a server of the release before, and asks for no proof', async () => {
    const { s, signedIn, show } = await app()
    s.signIn.older = true
    await signedIn()
    const w = await show()
    const before = s.calls.length
    await choose(w)
    expect($('password-prove')).toBeNull()
    expect(s.password.value).toBe(PASSWORD)
    expect(w.find('[data-testid="account-password"]').text()).toBe('Change password')
    const asked = s.calls.slice(before).filter((c) => c.startsWith('POST /me/password'))
    expect(asked).toEqual(['POST /me/password'])
  })

  it('asks for the emailed code when Shiro Cloud wants a proof, a wrong one first', async () => {
    const { s, signedIn, show } = await app()
    await signedIn()
    const w = await show()
    await choose(w)
    // Shiro Cloud asked for a proof: the dialog confirms it is the writer, and the code went out.
    const prove = $('password-prove')!
    expect(prove).not.toBeNull()
    expect(document.querySelector('.shiro-dialog-title')!.textContent).toBe('Confirm it’s you')
    expect(document.body.textContent).toContain('Before you add a password, confirm it’s you.')
    expect(prove.textContent).toContain('We sent a code to ines@example.com.')
    expect(s.password.emailed).toBe(true)
    expect(s.password.value).toBeNull()
    // The dialog offers to cancel only: the code is the way on.
    expect($('confirm')).toBeNull()
    expect($('password-prove-other')).toBeNull()
    await type('password-code', '000000')
    expect($('password-error')!.textContent!.trim()).toBe(
      'That is not the code. Check it and try again.',
    )
    expect(($('password-code') as HTMLInputElement).value).toBe('')
    expect(document.activeElement).toBe($('password-code'))
    await type('password-code', '246802')
    expect(s.password.value).toBe(PASSWORD)
    expect($('password-prove')).toBeNull()
    expect(w.find('[data-testid="account-password"]').text()).toBe('Change password')
    expect(w.text()).toContain('Password saved.')
  })

  it('says when the emailed code is over, and sends a new one when asked', async () => {
    const { s, signedIn, show } = await app()
    await signedIn()
    const w = await show()
    await choose(w)
    for (let i = 0; i < 4; i++) await type('password-code', '000000')
    await type('password-code', '000000')
    expect($('password-error')!.textContent!.trim()).toBe(
      'That code is over. Resend the email for a new one.',
    )
    expect(document.activeElement).toBe($('password-resend'))
    await press('password-resend')
    expect(s.password.emailsSent).toBe(2)
    expect($('password-error')).toBeNull()
    await type('password-code', '246802')
    expect(s.password.value).toBe(PASSWORD)
  })

  it('says five emails a day as the passkeys screen does, with a new one offered', async () => {
    const { s, signedIn, show } = await app()
    await signedIn()
    s.password.emailsSent = 5
    await choose(await show())
    expect($('password-error')!.textContent!.trim()).toBe(
      'Too many emails for today. Try again tomorrow.',
    )
    expect($('password-resend')).not.toBeNull()
  })

  it('says mail that cannot be sent quietly', async () => {
    const { s, signedIn, show } = await app()
    await signedIn()
    s.password.mailDown = true
    await choose(await show())
    expect($('password-error')!.textContent!.trim()).toBe('That didn’t work. Try again.')
  })

  it('asks for the authenticator’s code once two-step sign-in was turned on meanwhile', async () => {
    const { s, signedIn, show } = await app()
    await signedIn()
    const w = await show()
    s.signIn.twoStep = true
    await choose(w)
    expect($('password-prove')!.textContent).toContain('Type the code from your authenticator app.')
    expect($('password-error')).toBeNull()
    expect(document.activeElement).toBe($('password-code'))
    await type('password-code', '111222')
    expect(s.password.value).toBe(PASSWORD)
  })

  it('asks for the authenticator’s code with two-step sign-in, and holds too many wrong ones', async () => {
    const { s, signedIn, show } = await app()
    s.signIn.twoStep = true
    await signedIn()
    const w = await show()
    await choose(w)
    expect($('password-prove')!.textContent).toContain('Type the code from your authenticator app.')
    // No email goes out with two-step sign-in on.
    expect(s.calls).not.toContain('POST /me/password/email')
    await type('password-code', '000000')
    expect($('password-error')!.textContent!.trim()).toBe(
      'That is not the code. Check it and try again.',
    )
    s.passkeys.wrongCodes = 5
    await type('password-code', '111222')
    expect($('password-error')!.textContent!.trim()).toBe(
      'Too many wrong codes. Try again in an hour.',
    )
    expect(s.password.value).toBeNull()
  })

  it('leads with a passkey where the account holds one and the app runs it, the code next', async () => {
    const { s, fake, signedIn, show } = await app({ held: true })
    s.signIn.twoStep = true
    await signedIn()
    const w = await show()
    await choose(w)
    expect($('password-prove')!.textContent).toContain('Use a passkey')
    expect(fake.calls).toEqual([])
    // A sheet the writer closed says nothing; a passkey that does not prove it is said quietly.
    fake.refuse = 'notAllowed'
    await press('password-prove-passkey')
    expect($('password-error')).toBeNull()
    fake.signature = 'bad'
    await press('password-prove-passkey')
    expect($('password-error')!.textContent!.trim()).toBe('That didn’t work. Try again.')
    // The next proof the account takes, under it.
    await press('password-prove-other')
    expect($('password-prove')!.textContent).toContain('Type the code from your authenticator app.')
    await press('password-prove-other')
    fake.signature = 'sig'
    await press('password-prove-passkey')
    expect(s.password.value).toBe(PASSWORD)
  })

  it('asks for the emailed code in an app that runs no passkeys, and never for the passkey', async () => {
    const { s, signedIn, show } = await app({
      held: true,
      passkeys: false,
      base: new MemoryBackend({ projects: {} }),
    })
    await signedIn()
    const w = await show()
    await choose(w)
    expect($('password-prove-passkey')).toBeNull()
    expect($('password-prove-other')).toBeNull()
    expect($('password-prove')!.textContent).toContain('We sent a code to ines@example.com.')
    expect(s.calls).not.toContain('POST /passkeys/proof')
    await type('password-code', '246802')
    expect(s.password.value).toBe(PASSWORD)
  })

  it('goes back to the form for a password set meanwhile on another device', async () => {
    const { s, signedIn, show } = await app()
    await signedIn()
    const w = await show()
    await choose(w)
    // Set on another device while the code was on its way: the form asks for it as the current one.
    s.password.value = PASSWORD
    await type('password-code', '246802')
    expect($('password-prove')).toBeNull()
    expect($('password-current')).not.toBeNull()
    expect(document.querySelector('.shiro-dialog-title')!.textContent).toBe('Change password')
  })
})
