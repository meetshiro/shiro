import { expect, test, type Page } from '@playwright/test'
import { generateKeyPairSync, randomBytes } from 'node:crypto'

// Passkeys, as the web app runs them: the browser's own WebAuthn, answered here by Chromium's
// virtual authenticator, against Shiro Cloud answered in the test. The stub cannot check a
// signature (the service's own tests do): it checks what the browser sent, and the screens.
// The preview runs the browser's passkeys only when a test asks (`__shiroPasskeys`), as the web
// app does when it runs as a page; the desktop shell never does.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __shiroPasskeys: boolean }).__shiroPasskeys = true
    // How each request for a passkey was made: `conditional` for the autofill, none for a press.
    const asked: string[] = []
    ;(window as unknown as { __mediations: string[] }).__mediations = asked
    const get = navigator.credentials.get.bind(navigator.credentials)
    navigator.credentials.get = (o?: CredentialRequestOptions) => {
      asked.push(o?.mediation ?? 'none')
      return get(o)
    }
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
})

const ACCOUNT = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 120e6, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}
/** The account's passkey handle, the user id its passkeys carry (never the account id). */
const HANDLE = 'aGFuZGxlLWZvci1pbmVz'

const b64url = (bytes: Uint8Array) =>
  Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const challenge = () => b64url(crypto.getRandomValues(new Uint8Array(32)))
/** What the browser signed: its type, the challenge it answers, and the page that asked. */
/** How each request for a passkey was made in the page, in order. */
const mediations = (page: Page) =>
  page.evaluate(() => (window as unknown as { __mediations: string[] }).__mediations)
const clientData = (c: { response: { clientDataJSON: string } }) =>
  JSON.parse(Buffer.from(c.response.clientDataJSON, 'base64url').toString('utf8')) as {
    type: string
    challenge: string
    origin: string
  }

/** Chromium's virtual authenticator: a platform one that holds passkeys and verifies the user. */
async function authenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable', { enableUI: false })
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  })
  return {
    cdp,
    id: authenticatorId,
    credentials: async () =>
      (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials,
  }
}

interface Passkey {
  id: string
  credentialId: string
  name: string
  synced: boolean
  createdAt: string
  createdOn: string
  lastUsedAt: string | null
}

/**
 * Shiro Cloud's API, answered in the test, with passkeys on (`providers` names the RP ID
 * `localhost`, the preview's host). Returns every request the app made, and what it holds.
 * `lock`: Shiro Cloud lets a passkey be the only second step (off on the service by default).
 */
async function cloud(page: Page, o: { twoStep?: boolean; lock?: boolean } = {}) {
  const seen: { method: string; path: string; body: unknown }[] = []
  const held = {
    passkeys: [] as Passkey[],
    /** The challenge each kind of options was last made with. */
    challenges: {} as Record<string, string>,
    via: 'email',
    signedIn: false,
    proven: false,
    /** The autofill's options are answered: off, only a press asks for a passkey. */
    autofill: true,
    /** Wrong tries left on the emailed code. */
    emailTries: 5,
    /** Two-step sign-in is on, and whether with the authenticator app or passkeys alone. */
    twoStep: !!o.twoStep,
    authenticator: true,
    /** The account's password, once set: a first one takes the emailed code `246 802`. */
    password: false,
    passwordTries: 5,
    /** The one-time code a handoff's page was given (`h1`, from the desktop app). */
    handoffCode: null as string | null,
  }
  let polls = 0
  const account = () => ({
    ...ACCOUNT,
    ...(held.twoStep ? { twoStep: true } : {}),
    ...(held.passkeys.length ? { passkeys: held.passkeys.length } : {}),
    ...(held.password ? { password: true } : {}),
  })
  /** The second step a sign-in waits for, with passkeys alone saying there is no app. */
  const second = () => ({
    state: 'second',
    ...(held.passkeys.length ? { passkey: true } : {}),
    ...(held.authenticator ? {} : { authenticator: false }),
  })
  const info = (p: Passkey) => ({ ...p })
  const request = (kind: string, allow: boolean) => {
    held.challenges[kind] = challenge()
    return {
      options: {
        challenge: held.challenges[kind],
        rpId: 'localhost',
        timeout: 300_000,
        userVerification: 'required',
        ...(allow
          ? {
              allowCredentials: held.passkeys.map((p) => ({
                id: p.credentialId,
                type: 'public-key',
              })),
            }
          : {}),
      },
    }
  }
  const known = (c: { id: string }) => held.passkeys.find((p) => p.credentialId === c.id)
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    const path = new URL(r.url()).pathname
    const method = r.method()
    const body = r.postDataJSON() as Record<string, unknown> | null
    seen.push({ method, path, body })
    const json = (v: unknown, status = 200) => route.fulfill({ status, json: v })
    const signedIn = (via: string) => {
      held.signedIn = true
      held.via = via
      return json({ state: 'done', token: 'tok', account: account() })
    }
    if (path === '/v1/auth/providers')
      return json({ google: true, apple: false, passkey: 'localhost' })
    // The email's sign-in, finished by the link after a moment unless the code is typed.
    if (path === '/v1/auth/sign-in') {
      polls = 0
      held.proven = false
      return json({ request: 'r1', code: '123 456', expiresAt: '2030-01-01T00:00:00Z' })
    }
    if (path === '/v1/auth/sign-in/poll') {
      if (held.signedIn) return json({ state: 'expired' })
      if (held.twoStep) return json(held.proven ? second() : { state: 'waiting' })
      return ++polls < 2 ? json({ state: 'waiting' }) : signedIn('email')
    }
    if (path === '/v1/auth/sign-in/code') {
      if (!held.twoStep) return signedIn('email')
      held.proven = true
      return json(second())
    }
    if (path === '/v1/auth/sign-in/second/options')
      return held.passkeys.length
        ? json(request('second', true))
        : json({ code: 'none', message: 'No passkey' }, 409)
    if (path === '/v1/auth/sign-in/second') {
      if (body!.code === '111222' && held.authenticator) return signedIn('email')
      const c = body!.passkey as { id: string; response: { clientDataJSON: string } }
      const data = clientData(c)
      if (!known(c) || data.challenge !== held.challenges.second || data.type !== 'webauthn.get')
        return json({ state: 'wrong', left: 4 })
      return signedIn('passkey')
    }
    // A passkey on its own.
    // Chromium's virtual environment answers the autofill's request by itself as soon as the form
    // shows: a test that wants a press instead holds its options back.
    if (path === '/v1/auth/passkey/options')
      return held.autofill
        ? json(request('sign-in', false))
        : json({ code: 'not_set_up', message: 'Held back by the test' }, 503)
    if (path === '/v1/auth/passkey') {
      const c = body!.credential as { id: string; response: { clientDataJSON: string } }
      const p = known(c)
      if (!p) return json({ state: 'unknown' })
      const data = clientData(c)
      if (data.challenge !== held.challenges['sign-in'] || data.type !== 'webauthn.get')
        return json({ code: 'passkey', message: 'Not verified' }, 400)
      p.lastUsedAt = '2026-11-16T10:00:00Z'
      return signedIn('passkey')
    }
    // A passkey the desktop app handed to this browser (`#/passkey/h1`): the page runs it here
    // and gets the code that goes back to the app's loopback address. Nobody is signed in by it.
    if (path === '/v1/auth/passkey/handoff/options')
      return body!.id === 'h1' && !held.handoffCode
        ? json({
            ...request('handoff', false),
            device: 'Shiro for desktop',
            for: 'sign-in',
            back: 'loopback',
          })
        : json({ state: 'expired' })
    if (path === '/v1/auth/passkey/handoff/assert') {
      const c = body!.credential as { id: string; response: { clientDataJSON: string } }
      if (body!.id !== 'h1' || held.handoffCode) return json({ state: 'expired' })
      if (!known(c)) return json({ state: 'unknown' })
      const data = clientData(c)
      if (data.challenge !== held.challenges.handoff || data.type !== 'webauthn.get')
        return json({ code: 'passkey', message: 'Not verified' }, 400)
      held.handoffCode = b64url(randomBytes(32))
      return json({
        state: 'ok',
        code: held.handoffCode,
        back: { loopback: 'http://127.0.0.1:5123/callback' },
      })
    }
    if (path === '/v1/auth/sign-out') {
      held.signedIn = false
      return route.fulfill({ status: 204 })
    }
    if (path === '/v1/me') return json(account())
    if (path === '/v1/devices')
      return json([
        {
          id: 'd1',
          name: 'Shiro in the browser',
          lastSeen: '2026-11-16T00:00:00Z',
          current: true,
          via: held.via,
        },
      ])
    if (path === '/v1/projects') return json([])
    if (path === '/v1/two-step')
      return json({
        ...(held.twoStep
          ? { on: true, since: '2026-10-28T00:00:00Z', recoveryLeft: 10 }
          : { on: false }),
        ...(o.lock
          ? {
              authenticator: held.twoStep && held.authenticator,
              withPasskey: !held.twoStep && held.passkeys.length > 0,
            }
          : {}),
      })
    // Two-step sign-in turned on with a passkey alone, its assertion answering the proof's options.
    if (path === '/v1/two-step/on' && body!.passkey) {
      if (!o.lock) return json({ code: 'not_yet', message: 'Not yet' }, 409)
      const c = body!.passkey as { id: string; response: { clientDataJSON: string } }
      const data = clientData(c)
      if (!known(c) || data.challenge !== held.challenges.proof || data.type !== 'webauthn.get')
        return json({ code: 'passkey', message: 'Not verified' }, 400)
      held.twoStep = true
      held.authenticator = false
      return json({ codes: ['aaaaa-bbbbb', 'ccccc-ddddd'] })
    }
    // A first password takes the emailed code; one already there takes the current one.
    if (path === '/v1/me/password/email') {
      if (held.password) return json({ code: 'set', message: 'There is a password' }, 409)
      held.passwordTries = 5
      return route.fulfill({ status: 204 })
    }
    if (path === '/v1/me/password') {
      const proof = body!.proof as { emailCode?: string } | undefined
      if (!held.password) {
        if (!proof) return json({ code: 'proof', message: 'Confirm it is you' }, 403)
        if (String(proof.emailCode ?? '').replace(/\D/g, '') !== '246802')
          return json(
            { code: 'proof', message: 'That code does not work', left: --held.passwordTries },
            403,
          )
      }
      held.password = true
      return json(account())
    }
    if (path === '/v1/inbox/address') return json({ address: null })
    // The account's passkeys: no two-step sign-in here, so the emailed code (135 790) proves it.
    if (path === '/v1/passkeys' && method === 'GET')
      return json({
        passkeys: held.passkeys.map(info),
        proofs: [...(held.passkeys.length ? ['passkey'] : []), held.twoStep ? 'code' : 'email'],
        most: 20,
      })
    if (path === '/v1/passkeys/email') {
      if (held.twoStep)
        return json({ code: 'two_step', message: 'Use the code from your app' }, 409)
      held.emailTries = 5
      return route.fulfill({ status: 204 })
    }
    if (path === '/v1/passkeys/proof')
      return held.passkeys.length
        ? json(request('proof', true))
        : json({ code: 'none', message: 'No passkey' }, 409)
    if (path === '/v1/passkeys/options') {
      const code = String(body!.emailCode ?? body!.code ?? '').replace(/\D/g, '')
      // A wrong emailed code says how many tries it has left; the app's code does not.
      if (code !== (held.twoStep ? '111222' : '135790') && !body!.passkey)
        return json(
          {
            code: 'proof',
            message: 'That code does not work',
            ...(body!.emailCode !== undefined ? { left: --held.emailTries } : {}),
          },
          403,
        )
      held.challenges.register = challenge()
      return json({
        options: {
          challenge: held.challenges.register,
          rp: { id: 'localhost', name: 'Shiro' },
          user: { id: HANDLE, name: ACCOUNT.email, displayName: ACCOUNT.name },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' },
          ],
          timeout: 300_000,
          excludeCredentials: held.passkeys.map((p) => ({
            id: p.credentialId,
            type: 'public-key',
          })),
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          attestation: 'none',
        },
      })
    }
    if (path === '/v1/passkeys' && method === 'POST') {
      const c = body!.credential as {
        id: string
        response: { clientDataJSON: string; attestationObject: string }
      }
      const data = clientData(c)
      if (data.type !== 'webauthn.create' || data.challenge !== held.challenges.register)
        return json({ code: 'passkey', message: 'Not verified' }, 400)
      const p: Passkey = {
        id: `pk${held.passkeys.length + 1}`,
        credentialId: c.id,
        name: 'Chrome on Linux',
        synced: false,
        createdAt: '2026-11-16T09:00:00Z',
        createdOn: 'web',
        lastUsedAt: null,
      }
      held.passkeys.push(p)
      return json(info(p), 201)
    }
    const one = /^\/v1\/passkeys\/([^/]+)$/.exec(path)
    if (one) {
      const p = held.passkeys.find((x) => x.id === one[1])
      if (!p) return json({ code: 'passkey', message: 'No such passkey' }, 404)
      if (method === 'DELETE') {
        held.passkeys = held.passkeys.filter((x) => x !== p)
        return route.fulfill({ status: 204 })
      }
      const name = String(body!.name).trim()
      if (!name) return json({ code: 'name', message: 'A name is needed' }, 400)
      p.name = name
      return json(info(p))
    }
    return json({ code: 'missing', message: path }, 404)
  })
  return { seen, held }
}

/** Signs in with the email's link, as the account spec does. */
async function signInByEmail(page: Page) {
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
}

/**
 * Adds a passkey in Settings › Profile with the emailed code, keeping the name Shiro gave it. A
 * wrong code first: said, and typed over.
 */
async function addPasskey(page: Page) {
  // The Sign-in island's Passkeys row opens its dialog straight onto adding one.
  await page.getByTestId('two-step-passkeys-add').click()
  await expect(page.getByTestId('passkeys-prove')).toContainText(
    'We sent a code to ines@example.com.',
  )
  await page.getByTestId('passkeys-code').fill('000000')
  await expect(page.getByTestId('passkeys-error')).toHaveText(
    'That is not the code. Check it and try again.',
  )
  await expect(page.getByTestId('passkeys-code')).toHaveValue('')
  await expect(page.getByTestId('passkeys-code')).toBeFocused()
  await page.getByTestId('passkeys-code').fill('135790')
  // Proven: the browser's sheet opens on a press of its own.
  await page.getByTestId('passkeys-create').click()
  await expect(page.getByTestId('passkey-name-input')).toHaveValue('Chrome on Linux')
}

test('a passkey is added with the emailed code, then signs in by the button with no email', async ({
  page,
}) => {
  const va = await authenticator(page)
  const { seen, held } = await cloud(page)
  await page.goto('/#/settings/profile')
  await signInByEmail(page)

  const section = page.getByTestId('two-step-passkeys')
  await expect(section).toContainText(
    'Sign in with your face, fingerprint or device PIN instead of an email.',
  )
  await addPasskey(page)
  // The browser made it, on this authenticator, for the account's handle.
  const made = await va.credentials()
  expect(made).toHaveLength(1)
  expect(made[0]!.isResidentCredential).toBe(true)
  expect(made[0]!.userHandle).toBe(Buffer.from(HANDLE, 'base64url').toString('base64'))
  expect(held.passkeys[0]!.credentialId).toBe(
    Buffer.from(made[0]!.credentialId, 'base64').toString('base64url'),
  )
  await page.getByTestId('passkey-name-input').fill('Linux laptop')
  await page.getByTestId('passkey-save').click()
  await expect(page.getByTestId('passkey-name')).toHaveText('Linux laptop')
  await expect(page.getByTestId('passkey-row')).toContainText('On this device only')
  await expect(page.getByTestId('passkey-row')).toContainText('Not used yet')
  await page.getByTestId('passkeys-done').click()
  await expect(page.getByTestId('two-step-passkeys')).toContainText('1 passkey · Linux laptop')

  // The autofill would sign in by itself here (the next test): only the press is let through.
  held.autofill = false
  const options = () => seen.filter((s) => s.path === '/v1/auth/passkey/options').length
  const before = { options: options(), asked: (await mediations(page)).length }
  await page.getByTestId('sign-out').click()
  await expect(page.getByTestId('sign-in-email')).toBeVisible()
  await expect(page.getByTestId('sign-in-email')).toHaveAttribute('autocomplete', 'email webauthn')
  await expect.poll(options).toBe(before.options + 1)
  // Its options refused, the autofill says nothing.
  await expect(page.getByTestId('sign-in-error')).toHaveCount(0)
  held.autofill = true
  await page.getByTestId('sign-in-passkey').click()
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
  const asked = seen.find((s) => s.path === '/v1/auth/passkey')!.body as {
    credential: { id: string; response: { clientDataJSON: string } }
    device: string
  }
  expect(asked.device).toBe('Shiro in the browser')
  expect(clientData(asked.credential)).toMatchObject({
    type: 'webauthn.get',
    challenge: held.challenges['sign-in'],
    origin: 'http://localhost:4173',
  })
  // No email was asked for, and the sheet was the press's, not the autofill's.
  expect(seen.filter((s) => s.path === '/v1/auth/sign-in')).toHaveLength(1)
  expect((await mediations(page)).slice(before.asked)).toEqual(['none'])
  await expect(page.getByTestId('device-via-passkey')).toHaveText('Signed in with a passkey')
  // The provider was told every passkey the account holds, from the list asked once signed in:
  // the one just used is among them, so it stays.
  const signedInAt = seen.findIndex((s) => s.path === '/v1/auth/passkey')
  expect(seen.slice(signedInAt).some((s) => s.path === '/v1/passkeys')).toBe(true)
  expect(await va.credentials()).toHaveLength(1)
})

test('the email field offers the passkey in its autofill', async ({ page }) => {
  const va = await authenticator(page)
  const { seen } = await cloud(page)
  await page.goto('/#/settings/profile')
  await signInByEmail(page)
  await addPasskey(page)
  await page.getByTestId('passkey-save').click()
  await page.getByTestId('passkeys-done').click()
  expect(await va.credentials()).toHaveLength(1)
  const asked = (await mediations(page)).length
  await page.getByTestId('sign-out').click()
  // The form shows, and its autofill request waits with fresh options. Picking the passkey in
  // the autofill list is the browser's own UI, which a test cannot reach: Chromium's virtual
  // environment answers a conditional request by itself, so the writer is in with no press.
  await expect.poll(() => seen.filter((s) => s.path === '/v1/auth/passkey').length).toBe(1)
  await expect(page.getByTestId('account-email')).toHaveText('ines@example.com', {
    timeout: 10000,
  })
  expect((await mediations(page)).slice(asked)).toEqual(['conditional'])
  expect(seen.filter((s) => s.path === '/v1/auth/sign-in')).toHaveLength(1)
  expect(seen.filter((s) => s.path === '/v1/auth/passkey')).toHaveLength(1)
  await expect(page.getByTestId('device-via-passkey')).toHaveText('Signed in with a passkey')
})

test('the second step asks for the code first, the passkey a link under it', async ({ page }) => {
  await authenticator(page)
  const { seen, held } = await cloud(page, { twoStep: true })
  await page.goto('/#/settings/profile')
  // Signed in once with the authenticator's code, which also proves it is the writer.
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await page.getByTestId('sign-in-code-open').click()
  await page.getByTestId('sign-in-code-input').fill('654321')
  await expect(page.getByTestId('sign-in-second-passkey')).toHaveCount(0)
  await page.getByTestId('sign-in-second-input').fill('111222')
  await expect(page.getByTestId('account-email')).toBeVisible({ timeout: 10000 })
  await page.getByTestId('two-step-passkeys-add').click()
  await expect(page.getByTestId('passkeys-prove')).toContainText(
    'Type the code from your authenticator app.',
  )
  await page.getByTestId('passkeys-code').fill('111222')
  await page.getByTestId('passkeys-create').click()
  await page.getByTestId('passkey-save').click()
  await expect(page.getByTestId('passkey-row')).toHaveCount(1)
  await page.getByTestId('passkeys-done').click()
  // The account has a passkey: the island counts it, beside the app it works with.
  await expect(page.getByTestId('two-step-passkeys')).toContainText('1 passkey')
  await expect(page.getByTestId('two-step-app')).toContainText(
    'Its code also works as your second step.',
  )
  // The autofill would sign in by itself here: this sign-in goes by email.
  held.autofill = false
  const asked = (await mediations(page)).length
  await page.getByTestId('sign-out').click()

  // Signing in by email again: the code first, the passkey a link under it, never opened unpressed.
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await page.getByTestId('sign-in-code-open').click()
  await page.getByTestId('sign-in-code-input').fill('654321')
  const passkey = page.getByTestId('sign-in-second-passkey')
  await expect(passkey).toHaveText('Use a passkey instead')
  await expect(page.getByTestId('sign-in-second-input')).toBeFocused()
  await expect(page.getByTestId('sign-in-waiting')).toContainText(
    'Enter the 6-digit code from your authenticator app.',
  )
  await expect(page.getByTestId('sign-in-second-recovery')).toBeVisible()
  // Its options are fetched ahead, so the press opens the sheet with no network wait (Safari).
  await expect
    .poll(() => seen.filter((s) => s.path === '/v1/auth/sign-in/second/options').length)
    .toBe(1)
  expect((await mediations(page)).slice(asked)).toEqual([])
  await passkey.click()
  await expect(page.getByTestId('account-email')).toBeVisible({ timeout: 10000 })
  // The autofill's request had no options to wait with; the one sheet is the press's.
  expect((await mediations(page)).slice(asked)).toEqual(['none'])
  const second = seen.filter((s) => s.path === '/v1/auth/sign-in/second').at(-1)!.body as {
    request: string
    passkey: { response: { clientDataJSON: string } }
  }
  expect(second.request).toBe('r1')
  expect(clientData(second.passkey)).toMatchObject({
    type: 'webauthn.get',
    challenge: held.challenges.second,
  })
})

test('a passkey is renamed and removed in Settings', async ({ page }) => {
  const va = await authenticator(page)
  const { held } = await cloud(page)
  await page.goto('/#/settings/profile')
  await signInByEmail(page)
  await addPasskey(page)
  await page.getByTestId('passkey-save').click()
  await expect(page.getByTestId('passkey-name')).toHaveText('Chrome on Linux')

  await page.getByTestId('passkey-rename').click()
  await page.getByTestId('passkey-name-input').fill('Work laptop')
  await page.getByTestId('passkey-save').click()
  await expect(page.getByTestId('passkey-name')).toHaveText('Work laptop')
  expect(held.passkeys[0]!.name).toBe('Work laptop')

  await page.getByTestId('passkey-remove').click()
  await expect(page.getByTestId('passkeys-remove')).toContainText(
    'Remove Work laptop? You can still sign in with your email. Devices it signed in stay signed in.',
  )
  await page.getByTestId('passkey-remove-confirm').click()
  await expect(page.getByTestId('passkey-row')).toHaveCount(0)
  expect(held.passkeys).toEqual([])
  await expect(page.getByTestId('passkeys-add')).toBeVisible()
  await page.getByTestId('passkeys-done').click()
  await expect(page.getByTestId('two-step-passkeys-add')).toBeVisible()
  // The provider is told Shiro no longer knows it, by its credential id, and lets it go.
  await expect.poll(async () => (await va.credentials()).length).toBe(0)
})

test('a first password is set once the emailed code proves it is the writer', async ({ page }) => {
  const { seen } = await cloud(page)
  await page.goto('/#/settings/profile')
  await signInByEmail(page)
  await page.getByTestId('account-password').click()
  await page.getByTestId('password-new').fill('heron over the still pond')
  await page.getByTestId('confirm').click()
  // Shiro Cloud wants a proof before it sets a first password: the code goes out, and is asked.
  const prove = page.getByTestId('password-prove')
  await expect(prove).toContainText('We sent a code to ines@example.com.')
  await expect(page.getByText('Before you add a password, confirm it’s you.')).toBeVisible()
  await expect(page.getByTestId('password-code')).toBeFocused()
  await page.getByTestId('password-code').fill('000000')
  await expect(page.getByTestId('password-error')).toHaveText(
    'That is not the code. Check it and try again.',
  )
  await expect(page.getByTestId('password-code')).toHaveValue('')
  await page.getByTestId('password-code').fill('246802')
  await expect(page.getByTestId('account-password')).toHaveText('Change password')
  await expect(prove).toHaveCount(0)
  const sent = seen.filter((s) => s.path.startsWith('/v1/me/password'))
  expect(sent.map((s) => [s.path, s.body])).toEqual([
    ['/v1/me/password', { password: 'heron over the still pond' }],
    ['/v1/me/password/email', {}],
    ['/v1/me/password', { password: 'heron over the still pond', proof: { emailCode: '000000' } }],
    ['/v1/me/password', { password: 'heron over the still pond', proof: { emailCode: '246802' } }],
  ])
})

test('two-step sign-in goes on with a passkey, which is then the only second step', async ({
  page,
}) => {
  await authenticator(page)
  const { seen, held } = await cloud(page, { lock: true })
  await page.goto('/#/settings/profile')
  await signInByEmail(page)
  await addPasskey(page)
  await page.getByTestId('passkey-save').click()
  await expect(page.getByTestId('passkey-row')).toHaveCount(1)
  await page.getByTestId('passkeys-done').click()

  // The switch asks which: one press on the passkeys proves it, then the recovery codes.
  await page.getByTestId('two-step-turn-on').click()
  await expect(page.getByTestId('two-step-turn-on-app')).toHaveText('Use an authenticator app')
  await page.getByTestId('two-step-turn-on-passkey').click()
  await expect(page.getByTestId('two-step-codes')).toContainText('aaaaa-bbbbb')
  const on = seen.find((s) => s.path === '/v1/two-step/on')!.body as {
    passkey: { response: { clientDataJSON: string } }
  }
  expect(clientData(on.passkey)).toMatchObject({
    type: 'webauthn.get',
    challenge: held.challenges.proof,
  })
  await page.getByTestId('two-step-saved-box').check()
  await page.getByTestId('two-step-saved').click()
  await expect(page.getByTestId('two-step-on')).toHaveText(
    /New sign-ins ask for one of your passkeys\./,
  )
  await expect(page.getByTestId('two-step-app')).toContainText('Not set up.')

  // Signing in by email again: the passkey is the second step, the recovery code its way round.
  held.autofill = false
  await page.getByTestId('sign-out').click()
  await page.getByTestId('sign-in-email').fill('ines@example.com')
  await page.getByTestId('sign-in-link').click()
  await page.getByTestId('sign-in-code-open').click()
  await page.getByTestId('sign-in-code-input').fill('654321')
  const passkey = page.getByTestId('sign-in-second-passkey')
  await expect(passkey).toBeFocused()
  // One button: the recovery code waits behind its link.
  await expect(page.getByTestId('sign-in-second-form')).toHaveCount(0)
  await expect(page.getByTestId('sign-in-waiting')).not.toContainText('authenticator app')
  await expect(page.getByTestId('sign-in-second-recovery')).toBeVisible()
  await passkey.click()
  await expect(page.getByTestId('account-email')).toBeVisible({ timeout: 10000 })
  const second = seen.filter((s) => s.path === '/v1/auth/sign-in/second').at(-1)!.body as {
    passkey: { response: { clientDataJSON: string } }
  }
  expect(clientData(second.passkey)).toMatchObject({
    type: 'webauthn.get',
    challenge: held.challenges.second,
  })
})

test('the web app’s page runs a passkey the desktop app handed over, and goes back to it', async ({
  page,
}) => {
  const va = await authenticator(page)
  const { seen, held } = await cloud(page)
  // A passkey already on this authenticator, as one made on the web before.
  const id = randomBytes(16)
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  await va.cdp.send('WebAuthn.addCredential', {
    authenticatorId: va.id,
    credential: {
      credentialId: id.toString('base64'),
      isResidentCredential: true,
      rpId: 'localhost',
      privateKey: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
      userHandle: Buffer.from(HANDLE, 'base64url').toString('base64'),
      signCount: 0,
    },
  })
  held.passkeys.push({
    id: 'pk1',
    credentialId: b64url(id),
    name: 'Chrome on Linux',
    synced: false,
    createdAt: '2026-11-16T09:00:00Z',
    createdOn: 'web',
    lastUsedAt: null,
  })
  // The desktop app's loopback address: answered here, as the shell's listener would.
  const back: string[] = []
  await page.route('http://127.0.0.1:5123/**', (route) => {
    back.push(route.request().url())
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><title>Shiro</title><body>Signed in. You can close this tab and go back to Shiro.</body>',
    })
  })
  await page.goto('/#/passkey/h1')
  await expect(page.getByTestId('handoff-app')).toHaveText('Signing in to Shiro for desktop')
  await expect(page.getByTestId('handoff-only')).toContainText(
    'Continue only if you just asked for this in Shiro for desktop.',
  )
  // The browser wants a press: nothing was asked of it before.
  expect(await mediations(page)).toEqual([])
  await page.getByTestId('handoff-passkey').click()
  await page.waitForURL(/^http:\/\/127\.0\.0\.1:5123\/callback\?/)
  const to = new URL(page.url())
  expect(to.searchParams.get('h')).toBe('h1')
  expect(to.searchParams.get('code')).toBe(held.handoffCode)
  expect(back).toHaveLength(1)
  await expect(page.locator('body')).toHaveText(
    'Signed in. You can close this tab and go back to Shiro.',
  )
  const asserted = seen.find((s) => s.path === '/v1/auth/passkey/handoff/assert')!.body as {
    credential: { id: string; response: { clientDataJSON: string } }
  }
  expect(asserted.credential.id).toBe(b64url(id))
  expect(clientData(asserted.credential)).toMatchObject({
    type: 'webauthn.get',
    challenge: held.challenges.handoff,
    origin: 'http://localhost:4173',
  })
  // The page signed nobody in, in this browser or anywhere.
  expect(seen.some((s) => s.path === '/v1/auth/passkey')).toBe(false)
  expect(held.signedIn).toBe(false)
})
