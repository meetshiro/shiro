import { describe, expect, it } from 'vitest'
import {
  CloudApi,
  CloudError,
  PASSKEYS_MAX,
  twoStepAuthenticator,
  type PasskeyAssertion,
  type PasskeyAttestation,
} from '../src'

// What each passkey call sends to Shiro Cloud: the closed server is written against these routes,
// so a call that drifts from them fails here rather than in a writer's browser.

/** A Shiro Cloud that records each call and answers `answer`, as JSON or with no content. */
function recorder(
  answer: (path: string) => { status: number; body?: unknown } = () => ({ status: 200, body: {} }),
) {
  const calls: { method: string; path: string; body?: unknown }[] = []
  const fetch = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    calls.push({
      method: String(init.method),
      path,
      ...(init.body !== undefined ? { body: JSON.parse(String(init.body)) } : {}),
    })
    const a = answer(path)
    return a.body === undefined
      ? new Response(null, { status: a.status })
      : Response.json(a.body, { status: a.status })
  }) as unknown as typeof globalThis.fetch
  return { api: new CloudApi({ base: 'https://api.example', fetch, token: () => 't' }), calls }
}

const assertion: PasskeyAssertion = {
  id: 'cred',
  rawId: 'cred',
  type: 'public-key',
  response: { clientDataJSON: 'c', authenticatorData: 'a', signature: 's', userHandle: 'h' },
  clientExtensionResults: {},
}
const attestation: PasskeyAttestation = {
  id: 'cred',
  rawId: 'cred',
  type: 'public-key',
  response: { clientDataJSON: 'c', attestationObject: 'o', transports: ['internal'] },
  clientExtensionResults: {},
}

describe('passkey calls', () => {
  it('signs in with a passkey on its own', async () => {
    const { api, calls } = recorder()
    await api.passkeySignInOptions()
    await api.signInWithPasskey(assertion, 'Shiro on the web', 'fr')
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/auth/passkey/options', body: {} },
      {
        method: 'POST',
        path: '/v1/auth/passkey',
        body: { credential: assertion, device: 'Shiro on the web', locale: 'fr' },
      },
    ])
  })

  it('hands a passkey to the system browser and finishes with the verifier', async () => {
    const { api, calls } = recorder()
    await api.startPasskeyHandoff({
      device: 'Shiro for desktop',
      challenge: 'Y2hhbGxlbmdl',
      for: 'sign-in',
      back: { loopback: 'http://127.0.0.1:5123/callback' },
    })
    await api.startPasskeyHandoff({
      device: 'Shiro for Chrome',
      challenge: 'Y2hhbGxlbmdl',
      for: 'second',
      request: 'r1',
      back: { extension: 'abcdefghijklmnop' },
    })
    await api.passkeyHandoffOptions('h1')
    await api.assertPasskeyHandoff('h1', assertion)
    await api.finishPasskeyHandoff('h1', 'code-1', 'verifier-1')
    expect(calls).toEqual([
      {
        method: 'POST',
        path: '/v1/auth/passkey/handoff',
        body: {
          device: 'Shiro for desktop',
          challenge: 'Y2hhbGxlbmdl',
          for: 'sign-in',
          back: { loopback: 'http://127.0.0.1:5123/callback' },
        },
      },
      {
        method: 'POST',
        path: '/v1/auth/passkey/handoff',
        body: {
          device: 'Shiro for Chrome',
          challenge: 'Y2hhbGxlbmdl',
          for: 'second',
          request: 'r1',
          back: { extension: 'abcdefghijklmnop' },
        },
      },
      { method: 'POST', path: '/v1/auth/passkey/handoff/options', body: { id: 'h1' } },
      {
        method: 'POST',
        path: '/v1/auth/passkey/handoff/assert',
        body: { id: 'h1', credential: assertion },
      },
      {
        method: 'POST',
        path: '/v1/auth/passkey/handoff/finish',
        body: { id: 'h1', code: 'code-1', verifier: 'verifier-1' },
      },
    ])
    // A service without passkeys says so, for the app to say it quietly.
    const off = recorder(() => ({ status: 503, body: { code: 'not_set_up', message: 'Off' } }))
    const e = await off.api
      .startPasskeyHandoff({
        device: 'Shiro for desktop',
        challenge: 'c',
        for: 'sign-in',
        back: { loopback: 'http://127.0.0.1:1/callback' },
      })
      .catch((e) => e)
    expect(e).toMatchObject({ status: 503, code: 'not_set_up' })
  })

  it('takes the second step with a code as before, or with a passkey', async () => {
    const { api, calls } = recorder()
    await api.signInSecondStep('r1', '123456')
    await api.signInSecondStep('r1', { passkey: assertion })
    await api.secondStepPasskeyOptions({ request: 'r1' })
    await api.secondStepPasskeyOptions({ link: 'l1' })
    await api.enterWithLink('l1')
    await api.enterWithLink('l1', '123456')
    await api.enterWithLink('l1', { passkey: assertion })
    expect(calls.map((c) => [c.path, c.body])).toEqual([
      ['/v1/auth/sign-in/second', { request: 'r1', code: '123456' }],
      ['/v1/auth/sign-in/second', { request: 'r1', passkey: assertion }],
      ['/v1/auth/sign-in/second/options', { request: 'r1' }],
      ['/v1/auth/sign-in/second/options', { link: 'l1' }],
      ['/v1/auth/sign-in/enter', { link: 'l1' }],
      ['/v1/auth/sign-in/enter', { link: 'l1', code: '123456' }],
      ['/v1/auth/sign-in/enter', { link: 'l1', passkey: assertion }],
    ])
  })

  it('turns two-step sign-in off and renews its codes with a code or a passkey', async () => {
    const { api, calls } = recorder((path) =>
      path.endsWith('/off') ? { status: 204 } : { status: 200, body: { codes: [] } },
    )
    await api.turnOffTwoStep('123456')
    await api.turnOffTwoStep({ passkey: assertion })
    await api.renewRecoveryCodes({ passkey: assertion })
    expect(calls.map((c) => [c.path, c.body])).toEqual([
      ['/v1/two-step/off', { code: '123456' }],
      ['/v1/two-step/off', { passkey: assertion }],
      ['/v1/two-step/recovery', { passkey: assertion }],
    ])
  })

  it('asks the password route for the second step only when the app takes it', async () => {
    const { api, calls } = recorder()
    await api.signInWithPassword('ines@example.com', 'pw', 'Shiro admin')
    await api.signInWithPassword('ines@example.com', 'pw', 'Shiro admin', { second: true })
    expect(calls.map((c) => c.body)).toEqual([
      { email: 'ines@example.com', password: 'pw', device: 'Shiro admin' },
      { email: 'ines@example.com', password: 'pw', device: 'Shiro admin', second: true },
    ])
  })

  it('lists, adds, renames and removes the account’s passkeys', async () => {
    const { api, calls } = recorder((path) =>
      path === '/v1/passkeys/email' || path === '/v1/passkeys/p%2F1'
        ? { status: 204 }
        : { status: 200, body: {} },
    )
    await api.passkeys()
    await api.sendPasskeyCode()
    await api.passkeyProofOptions()
    await api.passkeyCreationOptions({ passkey: assertion })
    await api.passkeyCreationOptions({ code: '123456' })
    await api.passkeyCreationOptions({ emailCode: '654321' })
    await api.addPasskey(attestation)
    await api.addPasskey(attestation, 'My phone')
    await api.renamePasskey('p/1', 'Laptop')
    await api.removePasskey('p/1')
    expect(calls).toEqual([
      { method: 'GET', path: '/v1/passkeys' },
      { method: 'POST', path: '/v1/passkeys/email', body: {} },
      { method: 'POST', path: '/v1/passkeys/proof', body: {} },
      { method: 'POST', path: '/v1/passkeys/options', body: { passkey: assertion } },
      { method: 'POST', path: '/v1/passkeys/options', body: { code: '123456' } },
      { method: 'POST', path: '/v1/passkeys/options', body: { emailCode: '654321' } },
      { method: 'POST', path: '/v1/passkeys', body: { credential: attestation } },
      { method: 'POST', path: '/v1/passkeys', body: { credential: attestation, name: 'My phone' } },
      { method: 'PATCH', path: '/v1/passkeys/p%2F1', body: { name: 'Laptop' } },
      { method: 'DELETE', path: '/v1/passkeys/p%2F1' },
    ])
    expect(PASSKEYS_MAX).toBe(20)
    // A proof is one of the three, never two at once.
    const both = () =>
      // @ts-expect-error a code and an emailed code together
      api.passkeyCreationOptions({ code: '123456', emailCode: '654321' })
    expect(typeof both).toBe('function')
  })

  it('lists each passkey with its credential id, which an older server leaves out', async () => {
    const info = {
      id: 'p1',
      name: 'iCloud Keychain',
      synced: true,
      createdAt: '2026-11-16T09:00:00Z',
      createdOn: 'web',
      lastUsedAt: null,
    } as const
    const { api } = recorder(() => ({
      status: 200,
      body: {
        passkeys: [{ ...info, credentialId: 'Y3JlZA' }, info],
        proofs: ['passkey'],
        most: 20,
      },
    }))
    const { passkeys } = await api.passkeys()
    expect(passkeys.map((p) => p.credentialId)).toEqual(['Y3JlZA', undefined])
  })

  it('keeps what a refusal carried beside its code and message', async () => {
    const wrong = recorder(() => ({
      status: 403,
      body: { code: 'proof', message: 'That code does not work', left: 2 },
    }))
    const e = await wrong.api.passkeyCreationOptions({ emailCode: '000000' }).catch((e) => e)
    expect(e).toBeInstanceOf(CloudError)
    expect(e).toMatchObject({ status: 403, code: 'proof', message: 'That code does not work' })
    expect(e.extra).toEqual({ left: 2 })
    // A refusal with nothing more has none.
    const plain = recorder(() => ({ status: 403, body: { code: 'proof', message: 'No' } }))
    const p = await plain.api.passkeyCreationOptions({ code: '000000' }).catch((e) => e)
    expect(p.extra).toBeUndefined()
    // Errors made by hand, as before, have none either.
    expect(new CloudError(0, 'offline', 'Offline mode is on').extra).toBeUndefined()
  })

  it('throws the API’s error when a passkey does not verify', async () => {
    const { api } = recorder(() => ({
      status: 400,
      body: { code: 'passkey', message: 'That passkey did not work' },
    }))
    const e = await api.signInWithPasskey(assertion, 'Shiro on the web', 'en').catch((e) => e)
    expect(e).toBeInstanceOf(CloudError)
    expect(e).toMatchObject({ status: 400, code: 'passkey' })
  })

  it('sets a first password with a proof, and sends none where there is no proof to give', async () => {
    const { api, calls } = recorder((path) =>
      path.endsWith('/email') ? { status: 204 } : { status: 200, body: {} },
    )
    await api.setPassword('heron over the pond')
    await api.setPassword('heron over the pond', 'old one')
    await api.sendPasswordCode()
    await api.setPassword('heron over the pond', undefined, { emailCode: '135790' })
    await api.setPassword('heron over the pond', undefined, { code: '111222' })
    await api.setPassword('heron over the pond', undefined, { passkey: assertion })
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/me/password', body: { password: 'heron over the pond' } },
      {
        method: 'POST',
        path: '/v1/me/password',
        body: { password: 'heron over the pond', current: 'old one' },
      },
      { method: 'POST', path: '/v1/me/password/email', body: {} },
      {
        method: 'POST',
        path: '/v1/me/password',
        body: { password: 'heron over the pond', proof: { emailCode: '135790' } },
      },
      {
        method: 'POST',
        path: '/v1/me/password',
        body: { password: 'heron over the pond', proof: { code: '111222' } },
      },
      {
        method: 'POST',
        path: '/v1/me/password',
        body: { password: 'heron over the pond', proof: { passkey: assertion } },
      },
    ])
  })

  it('turns two-step sign-in on with a passkey, and adds or removes the authenticator app', async () => {
    const { api, calls } = recorder((path) =>
      path.endsWith('/authenticator/off') ? { status: 204 } : { status: 200, body: { codes: [] } },
    )
    await api.setUpTwoStep()
    await api.turnOnTwoStep('123456')
    await api.turnOnTwoStep({ passkey: assertion })
    await api.setUpTwoStep({ passkey: assertion })
    await api.setUpTwoStep('aaaaa-bbbbb')
    await api.removeAuthenticator('123456')
    await api.removeAuthenticator({ passkey: assertion })
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/two-step/setup' },
      { method: 'POST', path: '/v1/two-step/on', body: { code: '123456' } },
      { method: 'POST', path: '/v1/two-step/on', body: { passkey: assertion } },
      { method: 'POST', path: '/v1/two-step/setup', body: { passkey: assertion } },
      { method: 'POST', path: '/v1/two-step/setup', body: { code: 'aaaaa-bbbbb' } },
      { method: 'POST', path: '/v1/two-step/authenticator/off', body: { code: '123456' } },
      { method: 'POST', path: '/v1/two-step/authenticator/off', body: { passkey: assertion } },
    ])
    // An older server says nothing of the authenticator app: it is there whenever two-step is on.
    expect(twoStepAuthenticator({ on: true })).toBe(true)
    expect(twoStepAuthenticator({ on: false })).toBe(false)
    expect(twoStepAuthenticator({ on: true, authenticator: false })).toBe(false)
  })
})
