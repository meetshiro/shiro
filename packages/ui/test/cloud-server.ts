// Shiro Cloud in memory for the tests: the API, one shared document per project, and secrets.
import { createHash } from 'node:crypto'
import {
  Y,
  type Account,
  type CloudProject,
  type PasskeyAssertion,
  type PasskeyAttestation,
  type PasskeyCreationOptions,
  type PasskeyInfo,
  type PasskeyProof,
  type PasskeyRequestOptions,
} from '@shiro/core'
import type { SyncProvider } from '../src/cloud/cloud'
import type { PasskeyHandoffAnswer, PasskeyHandoffHost } from '../src/cloud/handoff'
import {
  PasskeyError,
  type PasskeyFailure,
  type PasskeyRunner,
  type PasskeySignal,
} from '../src/cloud/passkeys'

export const ACCOUNT: Account = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

/** A stand-in for Shiro Cloud: the API in memory and one shared document per project. */
export function server() {
  const projects: CloudProject[] = []
  const docs = new Map<string, Y.Doc>()
  const blobs = new Map<string, Uint8Array>()
  let polls = 0
  /**
   * The sign-in: handed over on the second poll unless a test waits longer, and only once. The
   * email carries the code `654 321` and the link `l1`; five wrong codes end it.
   */
  const state = {
    pollsToWait: 2,
    collected: false,
    tries: 0,
    minutes: 15,
    /** The account has two-step sign-in: its authenticator's code is `111 222`. */
    twoStep: false,
    /**
     * This session proved it is the writer a moment ago (the server's `provenUntil`): settings
     * take changes with no proof. Off by default, as for a session signed in long ago.
     */
    sessionProven: false,
    /** The address is proven: the sign-in waits for its second step. */
    proven: false,
    /**
     * An account created with a password (`/auth/sign-up`): its address waits for the code
     * `246 810` from the confirmation email. Five wrong codes end that code.
     */
    unconfirmed: false,
    /** The address already has an account, with another password: sign-up is refused. */
    exists: false,
    /** Confirmation emails sent after the first. */
    codesSent: 0,
    /** Wrong confirmation codes typed against the last email. */
    confirmTries: 0,
    /** Shiro Cloud of the release before: no sign-up route. */
    old: false,
    /** The address the account answers to, once changed (`/me/email`). */
    address: '',
    /** This device's session ended (signed out from another device, or expired). */
    revoked: false,
    /**
     * An authenticator app is set up (its code `111 222`). Two-step sign-in may be on without
     * one, with passkeys alone, where `passkeyLock` allows it. Its recovery code is `aaaaa-bbbbb`.
     */
    authenticator: true,
    /**
     * Shiro Cloud lets a passkey be the only second step. Off by default, as on the service: then
     * two-step sign-in answers as before, with no new field, and is turned on only with the app.
     */
    passkeyLock: false,
    /**
     * Shiro Cloud of the release before a first password took a proof: it sets one with none,
     * has no route to email the code (404), and says nothing new of two-step sign-in.
     */
    older: false,
  }
  /**
   * The account's password. A first one takes a fresh proof (unless `older`): one of its passkeys,
   * the authenticator's code or a recovery code with two-step sign-in, or the code `246 802`
   * emailed for it without. Five wrong codes end the emailed one.
   */
  const password = {
    value: null as string | null,
    emailed: false,
    tries: 5,
    emailsSent: 0,
    mailDown: false,
  }
  const PASSWORD_EMAIL_CODE = '246802'
  /** The recovery code that works, and the authenticator's code while there is one. */
  const RECOVERY = 'aaaaa-bbbbb'
  const secondCode = (code: string | undefined) =>
    code?.trim() === RECOVERY || (state.authenticator && code?.replace(/\D/g, '') === '111222')
  /** The authenticator's code typed while setting the app up. */
  let settingUp = false
  /**
   * Passkeys on this server, answered as Shiro Cloud answers them. `rpId` is what
   * `/auth/providers` names; none, and the server takes no passkeys (an older one). A credential
   * whose signature is `bad` does not verify, and one whose signature is `cloned` sent a sign
   * counter that went back. The emailed proof code is `135 790`, and the authenticator's
   * `111 222`.
   */
  const passkeys = {
    rpId: 'localhost' as string | undefined,
    /** The phone apps whose passkeys it takes (`passkeyApps`); null: it does not say. */
    apps: null as ('ios' | 'android')[] | null,
    list: [] as (PasskeyInfo & { credentialId: string })[],
    most: 20,
    made: 0,
    /** The account's passkey handle, the user id its passkeys carry. */
    handle: 'aGFuZGxl',
    /** The proof given for the creation options outstanding, if any. */
    proven: false,
    emailsSent: 0,
    /** Mail cannot be sent: neither the proof code nor `passkey_added` (503 `mail`). */
    mailDown: false,
    /** The emailed code went out (`/passkeys/email`) and can still be used. */
    emailed: false,
    /** Wrong tries left on the emailed code. */
    emailTries: 5,
    /** Wrong authenticator codes given as a proof this hour; at 5 the proof is held (429). */
    wrongCodes: 0,
    /** Credential ids already on other accounts (409 `exists`). */
    elsewhere: [] as string[],
    /** Passkeys whose credential id this server leaves out, as an older one does. */
    withoutId: [] as string[],
  }
  const PASSKEY_EMAIL_CODE = '135790'
  /**
   * Passkey handoffs, for an app that hands a passkey to the system browser. Each lasts
   * `minutes`, gives its code once, and is over once finished, or once a wrong code or verifier
   * was sent for it. `extensions`: the extension ids this server knows.
   */
  const handoffs = {
    list: new Map<
      string,
      {
        challenge: string
        for: 'sign-in' | 'second'
        request?: string
        back: { loopback: string } | { extension: string }
        device: string
        expiresAt: number
        code?: string
        over: boolean
      }
    >(),
    made: 0,
    minutes: 5,
    extensions: ['ext-shiro'],
  }
  /** A handoff that can still be used, or none. */
  const liveHandoff = (id: unknown) => {
    const h = typeof id === 'string' ? handoffs.list.get(id) : undefined
    return h && !h.over && h.expiresAt > Date.now() ? h : undefined
  }
  const LOOPBACK = /^http:\/\/(127\.0\.0\.1|localhost):\d+\//
  /** A passkey as Settings lists it, its credential id left out where `withoutId` says. */
  const listed = (p: PasskeyInfo & { credentialId: string }): PasskeyInfo => {
    const info: PasskeyInfo = { ...p }
    if (passkeys.withoutId.includes(p.id)) delete info.credentialId
    return info
  }
  const requestOptions = (challenge: string, allow: boolean): PasskeyRequestOptions => ({
    challenge,
    rpId: passkeys.rpId,
    timeout: 300_000,
    userVerification: 'required',
    ...(allow
      ? {
          allowCredentials: passkeys.list.map((p) => ({
            id: p.credentialId,
            type: 'public-key',
          })),
        }
      : {}),
  })
  /** Whether an assertion is one of the account's passkeys and verifies; it is then used. */
  const verifies = (a: PasskeyAssertion | undefined) => {
    const p = a && passkeys.list.find((x) => x.credentialId === a.id)
    if (!p || a.response.signature === 'bad') return false
    p.lastUsedAt = '2026-11-16T10:00:00Z'
    return true
  }
  const proofsOf = (): PasskeyProof[] => [
    ...(passkeys.list.length ? (['passkey'] as const) : []),
    ...(state.twoStep ? (['code'] as const) : (['email'] as const)),
  ]
  /** The account as Shiro Cloud has it. */
  const account = (): Account => ({
    ...ACCOUNT,
    ...(state.address ? { email: state.address } : {}),
    ...(state.unconfirmed ? { password: true, unconfirmed: true } : {}),
    ...(password.value !== null ? { password: true } : {}),
    ...(state.twoStep ? { twoStep: true } : {}),
    ...(passkeys.list.length ? { passkeys: passkeys.list.length } : {}),
  })
  /**
   * The second step a sign-in waits for, whether a passkey may take it, and, for an account on
   * with passkeys alone, that there is no authenticator's code to ask for.
   */
  const second = () => ({
    state: 'second',
    ...(passkeys.list.length ? { passkey: true } : {}),
    ...(state.authenticator ? {} : { authenticator: false }),
  })
  const calls: string[] = []
  /** Email to Inbox on this server: whether it takes mail, and the writer's address. */
  const mail = { on: true, address: null as string | null, made: 0 }
  const json = (v: unknown, status = 200) =>
    new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
  const fetch = (async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname.replace('/v1', '')
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    const auth = new Headers(init?.headers).get('authorization')
    if (path === '/auth/sign-in') {
      const body = JSON.parse(String(init!.body)) as { method: string }
      state.collected = false
      state.proven = false
      state.tries = 0
      polls = 0
      return json({
        request: 'r1',
        code: '123 456',
        // A sign-in can be finished for fifteen minutes (by Shiro Cloud's clock: `minutes`).
        expiresAt: new Date(Date.now() + state.minutes * 60_000).toISOString(),
        ...(body.method === 'email'
          ? {}
          : { url: `https://api.test/v1/auth/oauth/${body.method}/start?token=l1` }),
      })
    }
    if (path === '/auth/sign-in/poll') {
      if (state.collected) return json({ state: 'expired' })
      if (state.twoStep && state.proven) return json(second())
      if (++polls < state.pollsToWait) return json({ state: 'waiting' })
      state.collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    // The email's link, taken by the browser that asked for it: the request and the link both.
    if (path === '/auth/sign-in/claim') {
      const b = JSON.parse(String(init!.body)) as { request: string; link: string }
      if (b.request !== 'r1' || b.link !== 'l1' || state.collected)
        return json({ state: 'expired' })
      if (state.twoStep) {
        state.proven = true
        return json(second())
      }
      state.collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    // The code from the email, typed in the app that asked.
    if (path === '/auth/sign-in/code') {
      const b = JSON.parse(String(init!.body)) as { request: string; code: string }
      if (b.request !== 'r1' || state.collected || state.tries >= 5)
        return json({ state: 'expired' })
      if (b.code.replace(/\D/g, '') !== '654321')
        return ++state.tries < 5
          ? json({ state: 'wrong', left: 5 - state.tries })
          : json({ state: 'expired' })
      if (state.twoStep) {
        state.proven = true
        state.tries = 0
        return json(second())
      }
      state.collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    // The ways in this server finishes, and its passkeys' RP ID when it takes them.
    if (path === '/auth/providers')
      return json({
        google: true,
        apple: false,
        ...(passkeys.rpId ? { passkey: passkeys.rpId } : {}),
        ...(passkeys.apps ? { passkeyApps: passkeys.apps } : {}),
      })
    if (path === '/auth/passkey/options') {
      if (!passkeys.rpId) return json({ code: 'not_set_up', message: 'No passkeys here' }, 503)
      return json({ options: requestOptions('c-sign-in', false) })
    }
    // A passkey on its own: signed in, never followed by a second step.
    if (path === '/auth/passkey') {
      const b = JSON.parse(String(init!.body)) as { credential: PasskeyAssertion; device: string }
      if (!passkeys.list.some((p) => p.credentialId === b.credential.id))
        return json({ state: 'unknown' })
      if (b.credential.response.signature === 'cloned')
        return json({ code: 'passkey_cloned', message: 'Its sign counter went back' }, 400)
      if (!verifies(b.credential)) return json({ code: 'passkey', message: 'Not verified' }, 400)
      if (state.unconfirmed)
        return json({ code: 'unconfirmed', message: 'Confirm your email address first' }, 403)
      return json({ state: 'done', token: 'tok', account: account() })
    }
    // A passkey handed to the system browser: started by the app, run by the web app's page.
    if (path === '/auth/passkey/handoff') {
      if (!passkeys.rpId) return json({ code: 'not_set_up', message: 'No passkeys here' }, 503)
      const b = JSON.parse(String(init!.body)) as {
        device?: string
        challenge?: string
        for?: string
        request?: string
        back?: { loopback?: string; extension?: string }
      }
      const refuse = () => json({ code: 'handoff', message: 'Not a handoff' }, 400)
      if (typeof b.challenge !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(b.challenge))
        return refuse()
      if (b.for !== 'sign-in' && b.for !== 'second') return refuse()
      const loopback = b.back?.loopback
      const extension = b.back?.extension
      const back: { loopback: string } | { extension: string } | null = loopback
        ? LOOPBACK.test(loopback)
          ? { loopback }
          : null
        : extension
          ? { extension }
          : null
      if (!back) return refuse()
      if ('extension' in back && !handoffs.extensions.includes(back.extension))
        return json({ code: 'extension', message: 'Not an extension Shiro knows' }, 403)
      if (b.for === 'second' && (b.request !== 'r1' || !state.proven || state.collected))
        return json({ state: 'expired' })
      const id = `h${++handoffs.made}`
      const expiresAt = Date.now() + handoffs.minutes * 60_000
      handoffs.list.set(id, {
        challenge: b.challenge,
        for: b.for,
        ...(b.for === 'second' ? { request: b.request } : {}),
        back,
        device: String(b.device ?? ''),
        expiresAt,
        over: false,
      })
      return json({
        id,
        url: `https://app.meetshiro.com/#/passkey/${id}`,
        expiresAt: new Date(expiresAt).toISOString(),
      })
    }
    if (path === '/auth/passkey/handoff/options') {
      const b = JSON.parse(String(init!.body)) as { id?: string }
      const h = liveHandoff(b.id)
      if (!h || h.code) return json({ state: 'expired' })
      return json({
        options: requestOptions('c-handoff', h.for === 'second'),
        device: h.device,
        for: h.for,
        back: 'loopback' in h.back ? 'loopback' : 'extension',
      })
    }
    if (path === '/auth/passkey/handoff/assert') {
      const b = JSON.parse(String(init!.body)) as { id?: string; credential: PasskeyAssertion }
      const h = liveHandoff(b.id)
      if (!h || h.code) return json({ state: 'expired' })
      if (!passkeys.list.some((p) => p.credentialId === b.credential.id))
        return json({ state: 'unknown' })
      if (b.credential.response.signature === 'cloned')
        return json({ code: 'passkey_cloned', message: 'Its sign counter went back' }, 400)
      if (!verifies(b.credential)) return json({ code: 'passkey', message: 'Not verified' }, 400)
      h.code = `code-${b.id}-${'x'.repeat(40)}`
      return json({ state: 'ok', code: h.code, back: h.back })
    }
    // The app trades the code and its verifier for the session: once, and only with both right.
    if (path === '/auth/passkey/handoff/finish') {
      const b = JSON.parse(String(init!.body)) as { id?: string; code?: string; verifier?: string }
      const h = liveHandoff(b.id)
      if (!h || !h.code) return json({ state: 'expired' })
      const challenge = createHash('sha256')
        .update(String(b.verifier ?? ''))
        .digest('base64url')
      h.over = true
      if (b.code !== h.code || challenge !== h.challenge)
        return json({ code: 'handoff', message: 'Not this handoff' }, 400)
      if (h.for === 'sign-in') return json({ state: 'done', token: 'tok', account: account() })
      if (h.request !== 'r1' || !state.proven || state.collected) return json({ state: 'expired' })
      state.collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    // Options for a passkey as the second step: of the sign-in asked here, or of the link's.
    if (path === '/auth/sign-in/second/options') {
      const b = JSON.parse(String(init!.body)) as { request?: string; link?: string }
      const waits =
        b.request !== undefined
          ? b.request === 'r1' && state.proven && !state.collected
          : b.link === 'l1' && state.twoStep && !state.collected
      if (!waits) return json({ state: 'expired' })
      if (!passkeys.list.length) return json({ code: 'none', message: 'No passkey' }, 409)
      return json({ options: requestOptions('c-second', true) })
    }
    // The second step of an account with two-step sign-in, from the app that asked.
    if (path === '/auth/sign-in/second') {
      const b = JSON.parse(String(init!.body)) as {
        request: string
        code?: string
        passkey?: PasskeyAssertion
      }
      if (b.request !== 'r1' || !state.proven || state.collected) return json({ state: 'expired' })
      const ok = b.passkey ? verifies(b.passkey) : secondCode(b.code)
      if (!ok)
        return ++state.tries < 5
          ? json({ state: 'wrong', left: 5 - state.tries })
          : json({ state: 'expired' })
      state.collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    // The link in a browser that did not ask: whose it is, then a session for that browser.
    if (path === '/auth/sign-in/link' || path === '/auth/sign-in/enter') {
      const b = JSON.parse(String(init!.body)) as {
        link: string
        code?: string
        passkey?: PasskeyAssertion
      }
      if (b.link !== 'l1' || state.collected) return json({ state: 'expired' })
      if (path.endsWith('/link')) return json({ state: 'ready', email: ACCOUNT.email })
      if (state.twoStep && !b.code && !b.passkey) return json(second())
      if (state.twoStep && b.passkey && !verifies(b.passkey))
        return json({ state: 'wrong', left: 4 })
      if (state.twoStep && b.code && !secondCode(b.code)) return json({ state: 'wrong', left: 4 })
      state.collected = true
      return json({ state: 'done', token: 'tok', account: ACCOUNT })
    }
    // An account created with a password: signed in at once, its address confirmed afterwards.
    if (path === '/auth/sign-up') {
      if (state.old) return json({ code: 'signed_out', message: 'Sign in again' }, 401)
      if (state.exists)
        return json({ code: 'exists', message: 'This address already has an account' }, 409)
      state.unconfirmed = true
      state.confirmTries = 0
      return json({ token: 'tok', account: account() })
    }
    if (auth !== 'Bearer tok' || state.revoked)
      return json({ code: 'auth', message: 'Sign in' }, 401)
    if (path === '/me') return json(account())
    if (path === '/me/email/confirm') {
      const b = JSON.parse(String(init!.body)) as { code: string }
      if (!state.unconfirmed) return json({ state: 'done', account: account() })
      if (state.confirmTries >= 5) return json({ state: 'expired' })
      if (b.code.replace(/\D/g, '') !== '246810')
        return ++state.confirmTries < 5
          ? json({ state: 'wrong', left: 5 - state.confirmTries })
          : json({ state: 'expired' })
      state.unconfirmed = false
      return json({ state: 'done', account: account() })
    }
    // What waits for the address to be confirmed: sharing a book, here.
    if (/^\/projects\/[^/]+\/invites$/.test(path) && method === 'POST' && state.unconfirmed)
      return json({ code: 'unconfirmed', message: 'Confirm your email address first' }, 403)
    // A mistyped address, changed before it is confirmed.
    if (path === '/me/email') {
      const b = JSON.parse(String(init!.body)) as { email: string }
      if (b.email === 'taken@example.com')
        return json({ code: 'exists', message: 'This address already has an account' }, 409)
      state.address = b.email
      state.confirmTries = 0
      return json(account())
    }
    if (path === '/me/email/code') {
      // Five emails a day, the first included.
      if (state.codesSent >= 4)
        return json({ code: 'too_many', message: 'Too many emails. Try again tomorrow' }, 429)
      state.codesSent++
      state.confirmTries = 0
      return new Response(null, { status: 204 })
    }
    // The password: a first one takes a fresh proof, unless this is the release before.
    if (path === '/me/password/email') {
      if (state.older) return json({ code: 'missing', message: path }, 404)
      if (password.value !== null || state.unconfirmed)
        return json({ code: 'set', message: 'The account has a password' }, 409)
      if (state.twoStep)
        return json({ code: 'two_step', message: 'Use the code from your app' }, 409)
      if (password.emailsSent >= 5)
        return json({ code: 'too_many', message: 'Too many emails today' }, 429)
      if (password.mailDown) return json({ code: 'mail', message: 'The email did not go' }, 503)
      password.emailsSent++
      password.emailed = true
      password.tries = 5
      return new Response(null, { status: 204 })
    }
    if (path === '/me/password') {
      const b = JSON.parse(String(init!.body)) as {
        password: string
        current?: string
        proof?: { passkey?: PasskeyAssertion; code?: string; emailCode?: string }
      }
      if (b.password.length < 10) return json({ code: 'weak', message: 'Too weak' }, 400)
      if (password.value !== null || state.unconfirmed) {
        if (b.current !== (password.value ?? 'heron over the still pond'))
          return json({ code: 'current', message: 'Not the current password' }, 401)
      } else if (!state.older) {
        const p = b.proof
        const refused = (left?: number) =>
          json(
            {
              code: 'proof',
              message: 'Confirm it is you',
              ...(left === undefined ? {} : { left }),
            },
            403,
          )
        if (!p) return refused()
        if (p.passkey) {
          if (!passkeys.list.length || !verifies(p.passkey)) return refused()
        } else if (p.code !== undefined) {
          if (!state.twoStep) return refused()
          if (passkeys.wrongCodes >= 5)
            return json({ code: 'too_many', message: 'Too many wrong codes' }, 429)
          if (!secondCode(p.code)) {
            passkeys.wrongCodes++
            return refused()
          }
        } else if (p.emailCode !== undefined) {
          if (state.twoStep) return refused()
          // A code that is over, or was never sent, has no tries left.
          if (!password.emailed) return refused(0)
          if (p.emailCode.replace(/\D/g, '') !== PASSWORD_EMAIL_CODE) {
            if (--password.tries <= 0) password.emailed = false
            return refused(password.tries)
          }
          // It works once.
          password.emailed = false
        } else return refused()
      }
      password.value = b.password
      return json(account())
    }
    if (path === '/projects' && method === 'GET') return json(projects)
    if (path === '/projects' && method === 'POST') {
      const body = JSON.parse(String(init!.body))
      const p: CloudProject = {
        id: `c${projects.length + 1}`,
        words: 0,
        size: 0,
        updatedAt: '2026-10-28T02:00:00Z',
        ...body,
      }
      projects.push(p)
      return json(p)
    }
    // A book joins or leaves a series (docs/series/cloud.md); other fields are kept as sent.
    const one = /^\/projects\/([^/]+)$/.exec(path)
    if (one && method === 'DELETE') {
      const i = projects.findIndex((x) => x.id === one[1])
      if (i < 0) return json({ code: 'project', message: 'No such project' }, 404)
      // A series goes once its books have left it.
      if (projects.some((x) => x.series?.id === one[1]))
        return json({ code: 'has_books', message: 'Its books leave the series first' }, 409)
      projects.splice(i, 1)
      return new Response(null, { status: 204 })
    }
    if (one && method === 'PATCH') {
      const p = projects.find((x) => x.id === one[1])
      if (!p) return json({ code: 'project', message: 'No such project' }, 404)
      const b = JSON.parse(String(init!.body)) as Record<string, unknown>
      const { series, ...rest } = b as { series?: { id: string; index?: number } | null }
      Object.assign(p, rest)
      if (series === null) delete p.series
      else if (series) {
        const last = Math.max(
          0,
          ...projects.map((x) => (x.series?.id === series.id ? x.series.index : 0)),
        )
        p.series = { id: series.id, index: series.index ?? last + 1 }
      }
      return json(p)
    }
    const blob = /^\/projects\/([^/]+)\/blobs\/(\w+)$/.exec(path)
    if (blob && method === 'PUT') {
      blobs.set(blob[2]!, new Uint8Array(init!.body as ArrayBuffer))
      return new Response(null, { status: 204 })
    }
    const inbox = /^\/inbox\/blobs\/(\w+)$/.exec(path)
    if (inbox && method === 'PUT') {
      blobs.set(`inbox/${inbox[1]}`, new Uint8Array(init!.body as ArrayBuffer))
      return new Response(null, { status: 204 })
    }
    if (inbox && blobs.has(`inbox/${inbox[1]}`))
      return new Response(blobs.get(`inbox/${inbox[1]}`) as Uint8Array<ArrayBuffer>)
    // Email to Inbox: none until asked, a new one each time it is asked again.
    if (path === '/inbox/address') {
      if (!mail.on) return json({ code: 'inbound_off', message: 'Not set up' }, 503)
      if (method === 'POST') mail.address = `addr${++mail.made}@in.meetshiro.com`
      if (method === 'DELETE') {
        mail.address = null
        return new Response(null, { status: 204 })
      }
      return json({ address: mail.address })
    }
    if (path === '/auth/sign-out') return new Response(null, { status: 204 })
    // Two-step sign-in, turned off or its recovery codes made again with a code or a passkey.
    // With `passkeyLock`, whether the app is set up, and whether a passkey alone would turn it on.
    const provenUntil = () =>
      state.sessionProven ? { provenUntil: new Date(Date.now() + 10 * 60_000).toISOString() } : {}
    if (path === '/two-step' && method === 'GET')
      return json({
        ...provenUntil(),
        ...(state.twoStep ? { on: true, recoveryLeft: 10 } : { on: false }),
        ...(state.passkeyLock && !state.older
          ? {
              authenticator: state.twoStep && state.authenticator,
              withPasskey: !state.twoStep && passkeys.list.length > 0,
            }
          : {}),
      })
    // Setting the app up: on with passkeys alone, the second step goes first.
    if (path === '/two-step/setup') {
      const b = (init?.body ? JSON.parse(String(init.body)) : {}) as {
        code?: string
        passkey?: PasskeyAssertion
      }
      if (state.twoStep && state.authenticator)
        return json({ code: 'on', message: 'Already on' }, 409)
      if (state.twoStep) {
        const ok = b.passkey ? verifies(b.passkey) : b.code?.trim() === RECOVERY
        if (!ok) return json({ code: b.passkey ? 'passkey' : 'code', message: 'Not the code' }, 400)
      }
      settingUp = true
      return json({
        secret: 'JBSWY3DPEHPK3PXP',
        uri: 'otpauth://totp/Shiro:ines@example.com?secret=JBSWY3DPEHPK3PXP',
        qr: '<svg xmlns="http://www.w3.org/2000/svg"/>',
      })
    }
    if (path === '/two-step/on') {
      const b = JSON.parse(String(init!.body)) as { code?: string; passkey?: PasskeyAssertion }
      if (b.passkey) {
        if (!state.passkeyLock || state.older)
          return json({ code: 'not_yet', message: 'Not with a passkey alone yet' }, 409)
        if (!passkeys.list.length) return json({ code: 'none', message: 'No passkey' }, 409)
        if (!verifies(b.passkey)) return json({ code: 'passkey', message: 'Not verified' }, 400)
        state.twoStep = true
        state.authenticator = false
        return json({ codes: [RECOVERY] })
      }
      if (!settingUp || b.code?.replace(/\D/g, '') !== '111222')
        return json({ code: 'code', message: 'Not the code' }, 400)
      settingUp = false
      // An app added to an account on by passkeys alone keeps its codes: none new.
      const was = state.twoStep
      state.twoStep = true
      state.authenticator = true
      return json({ codes: was ? [] : [RECOVERY] })
    }
    // The app removed while the account's passkeys keep two-step sign-in on.
    if (path === '/two-step/authenticator/off') {
      if (!state.passkeyLock || state.older)
        return json({ code: 'not_yet', message: 'Not with a passkey alone yet' }, 409)
      if (!state.twoStep || !state.authenticator || !passkeys.list.length)
        return json({ code: 'none', message: 'Nothing to remove' }, 409)
      const b = JSON.parse(String(init!.body)) as { code?: string; passkey?: PasskeyAssertion }
      const ok = b.passkey ? verifies(b.passkey) : secondCode(b.code)
      if (!ok) return json({ code: b.passkey ? 'passkey' : 'code', message: 'Not the code' }, 400)
      state.authenticator = false
      return new Response(null, { status: 204 })
    }
    if (path === '/two-step/off' || path === '/two-step/recovery') {
      const b = JSON.parse(String(init!.body)) as { code?: string; passkey?: PasskeyAssertion }
      const ok = b.passkey
        ? verifies(b.passkey)
        : b.code === undefined
          ? state.sessionProven
          : secondCode(b.code)
      if (!ok) return json({ code: b.passkey ? 'passkey' : 'code', message: 'Not the code' }, 400)
      if (path.endsWith('/off')) {
        state.twoStep = false
        state.authenticator = true
        return new Response(null, { status: 204 })
      }
      return json({ codes: [RECOVERY] })
    }
    // The account's passkeys (Settings › Profile).
    if (path.startsWith('/passkeys') && !passkeys.rpId)
      return json({ code: 'missing', message: path }, 404)
    if (path === '/passkeys' && method === 'GET')
      return json({
        passkeys: passkeys.list.map(listed),
        proofs: proofsOf(),
        most: passkeys.most,
        ...provenUntil(),
      })
    if (path === '/passkeys/email') {
      if (state.unconfirmed)
        return json({ code: 'unconfirmed', message: 'Confirm your email address first' }, 403)
      // With two-step sign-in on, its code is the proof: an emailed one is not.
      if (state.twoStep)
        return json({ code: 'two_step', message: 'Use the code from your app' }, 409)
      if (passkeys.emailsSent >= 5)
        return json({ code: 'too_many', message: 'Too many emails today' }, 429)
      if (passkeys.mailDown) return json({ code: 'mail', message: 'The email did not go' }, 503)
      passkeys.emailsSent++
      passkeys.emailed = true
      passkeys.emailTries = 5
      return new Response(null, { status: 204 })
    }
    if (path === '/passkeys/proof') {
      if (!passkeys.list.length) return json({ code: 'none', message: 'No passkey' }, 409)
      return json({ options: requestOptions('c-proof', true) })
    }
    if (path === '/passkeys/options') {
      if (state.unconfirmed)
        return json({ code: 'unconfirmed', message: 'Confirm your email address first' }, 403)
      if (passkeys.list.length >= passkeys.most)
        return json({ code: 'most', message: 'Too many passkeys' }, 409)
      const b = JSON.parse(String(init!.body)) as {
        passkey?: PasskeyAssertion
        code?: string
        emailCode?: string
      }
      const proofs = proofsOf()
      const refused = (left?: number) =>
        json(
          {
            code: 'proof',
            message: 'That proof does not work',
            ...(left === undefined ? {} : { left }),
          },
          403,
        )
      if (b.passkey === undefined && b.code === undefined && b.emailCode === undefined) {
        // Nothing given: taken only from a session proven a moment ago.
        if (!state.sessionProven) return refused()
      } else if (b.passkey) {
        if (!proofs.includes('passkey') || !verifies(b.passkey)) return refused()
      } else if (b.code !== undefined) {
        if (!proofs.includes('code')) return refused()
        if (passkeys.wrongCodes >= 5)
          return json({ code: 'too_many', message: 'Too many wrong codes' }, 429)
        if (b.code.replace(/\D/g, '') !== '111222') {
          passkeys.wrongCodes++
          return refused()
        }
      } else {
        if (!proofs.includes('email')) return refused()
        // A code that is over, or was never sent, has no tries left.
        if (!passkeys.emailed) return refused(0)
        if (b.emailCode?.replace(/\D/g, '') !== PASSKEY_EMAIL_CODE) {
          if (--passkeys.emailTries <= 0) passkeys.emailed = false
          return refused(passkeys.emailTries)
        }
        // It works once.
        passkeys.emailed = false
      }
      passkeys.proven = true
      const options: PasskeyCreationOptions = {
        challenge: 'c-register',
        rp: { id: passkeys.rpId, name: 'Shiro' },
        user: { id: passkeys.handle, name: account().email, displayName: account().name },
        pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
        timeout: 300_000,
        excludeCredentials: passkeys.list.map((p) => ({ id: p.credentialId, type: 'public-key' })),
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        attestation: 'none',
      }
      return json({ options })
    }
    if (path === '/passkeys' && method === 'POST') {
      const b = JSON.parse(String(init!.body)) as { credential: PasskeyAttestation; name?: string }
      // The creation options are taken once, whatever comes of them: the proof is given again.
      const proven = passkeys.proven
      passkeys.proven = false
      if (!proven) return json({ code: 'passkey', message: 'Prove it is you again' }, 400)
      if (
        passkeys.elsewhere.includes(b.credential.id) ||
        passkeys.list.some((p) => p.credentialId === b.credential.id)
      )
        return json({ code: 'exists', message: 'This passkey is on an account' }, 409)
      if (passkeys.list.length >= passkeys.most)
        return json({ code: 'most', message: 'Too many passkeys' }, 409)
      if (passkeys.mailDown) return json({ code: 'mail', message: 'The email did not go' }, 503)
      const p = {
        id: `pk${++passkeys.made}`,
        credentialId: b.credential.id,
        name: b.name ?? 'iCloud Keychain',
        provider: 'iCloud Keychain',
        synced: true,
        createdAt: '2026-11-16T09:00:00Z',
        createdOn: 'web' as const,
        lastUsedAt: null,
      }
      passkeys.list.push(p)
      return json(listed(p), 201)
    }
    const passkey = /^\/passkeys\/([^/]+)$/.exec(path)
    if (passkey) {
      const p = passkeys.list.find((x) => x.id === passkey[1])
      if (!p) return json({ code: 'passkey', message: 'No such passkey' }, 404)
      if (method === 'DELETE') {
        // The last passkey of an account on with passkeys alone: two-step sign-in goes off first.
        if (state.twoStep && !state.authenticator && passkeys.list.length === 1)
          return json({ code: 'last', message: 'Turn two-step sign-in off first' }, 409)
        passkeys.list = passkeys.list.filter((x) => x !== p)
        return new Response(null, { status: 204 })
      }
      const name = (JSON.parse(String(init!.body)) as { name: string }).name.trim().slice(0, 64)
      if (!name) return json({ code: 'name', message: 'A name is needed' }, 400)
      p.name = name
      return json(listed(p))
    }
    return json({ code: 'missing', message: path }, 404)
  }) as typeof globalThis.fetch
  /**
   * Each device's document stays in step with the server's copy, as Hocuspocus does: each side
   * first gets what the other holds (a device marks a document it makes before it connects).
   */
  const provider = (o: { name: string; document: Y.Doc }): SyncProvider => {
    const shared = docs.get(o.name) ?? new Y.Doc()
    docs.set(o.name, shared)
    Y.applyUpdate(shared, Y.encodeStateAsUpdate(o.document), 'device')
    Y.applyUpdate(o.document, Y.encodeStateAsUpdate(shared))
    o.document.on(
      'update',
      (u: Uint8Array, origin: unknown) => origin !== 'server' && Y.applyUpdate(shared, u, 'device'),
    )
    shared.on(
      'update',
      (u: Uint8Array, origin: unknown) =>
        origin !== 'device' && Y.applyUpdate(o.document, u, 'server'),
    )
    return { on: () => undefined, unsyncedChanges: 0, isSynced: true, destroy: () => undefined }
  }
  return {
    fetch,
    provider,
    projects,
    docs,
    blobs,
    calls,
    signIn: state,
    mail,
    passkeys,
    password,
    handoffs,
  }
}

export function memorySecrets() {
  const m = new Map<string, string>()
  return {
    get: async (k: string) => m.get(k) ?? null,
    set: async (k: string, v: string) => void m.set(k, v),
    remove: async (k: string) => void m.delete(k),
  }
}

/**
 * A passkey runner standing in for the browser's sheet: it answers with the passkey the test
 * names (`use`), or refuses as the test says (`refuse`). The autofill waits until the test picks
 * a passkey (`pick`); starting any other request, or `cancel`, stops it, as the browser does.
 */
export function fakePasskeys(o: { autofill?: boolean; rpId?: string } = {}) {
  const calls: string[] = []
  const signals: PasskeySignal[] = []
  let waiting: { pick: (id: string) => void; stop: (why: PasskeyFailure) => void } | null = null
  const fake = {
    calls,
    signals,
    /** The credential id the next sheet answers with. */
    use: 'cred-1',
    /** The signature it sends: `bad` does not verify. */
    signature: 'sig',
    /** The credential id a passkey made answers with. */
    make: 'cred-new',
    /** The next sheet ends without a passkey, for this reason. */
    refuse: null as PasskeyFailure | null,
    /** Which sheet `refuse` waits for: any, or only the one that makes a passkey. */
    refuseOn: 'any' as 'any' | 'create',
    /** Options each call was given. */
    given: [] as (PasskeyRequestOptions | PasskeyCreationOptions)[],
    /** Whether an autofill request waits now. */
    get waiting() {
      return !!waiting
    },
    /** The writer picks a passkey in the email field's autofill. */
    pick(id?: string) {
      waiting?.pick(id ?? fake.use)
    },
  }
  const assertion = (id: string): PasskeyAssertion => ({
    id,
    rawId: id,
    type: 'public-key',
    response: {
      clientDataJSON: 'cd',
      authenticatorData: 'ad',
      signature: fake.signature,
      userHandle: 'aGFuZGxl',
    },
    clientExtensionResults: {},
  })
  /** A new request stops the one waiting, as the browser library does. */
  const takeOver = () => {
    waiting?.stop('aborted')
    waiting = null
  }
  const answer = (making = false) => {
    if (!fake.refuse || (fake.refuseOn === 'create' && !making)) return
    const why = fake.refuse
    fake.refuse = null
    throw new PasskeyError(why)
  }
  const runner: PasskeyRunner = {
    usable: (rpId) => rpId === (o.rpId ?? 'localhost'),
    async get(options) {
      takeOver()
      calls.push('get')
      fake.given.push(options)
      answer()
      return assertion(fake.use)
    },
    async create(options) {
      takeOver()
      calls.push('create')
      fake.given.push(options)
      answer(true)
      return {
        id: fake.make,
        rawId: fake.make,
        type: 'public-key',
        response: { clientDataJSON: 'cd', attestationObject: 'ao', transports: ['internal'] },
        clientExtensionResults: {},
      }
    },
    ...(o.autofill === false
      ? {}
      : {
          autofill(options: PasskeyRequestOptions) {
            takeOver()
            calls.push('autofill')
            fake.given.push(options)
            return new Promise<PasskeyAssertion>((resolve, reject) => {
              const me = {
                pick: (id: string) => {
                  if (waiting === me) waiting = null
                  resolve(assertion(id))
                },
                stop: (why: PasskeyFailure) => reject(new PasskeyError(why)),
              }
              waiting = me
            })
          },
          autofillAvailable: async () => true,
        }),
    cancel() {
      calls.push('cancel')
      takeOver()
    },
    async signal(s) {
      signals.push(s)
    },
  }
  return { runner, fake }
}

/**
 * A host that hands passkeys to the system browser, standing in for the desktop app's loopback
 * address or the extension: it records the pages it opened, and the test answers in the
 * browser's place (`answer`). `cancels` counts the waits it was told to stop listening for.
 */
export function fakeHandoff(
  back: { loopback: string } | { extension: string } = {
    loopback: 'http://127.0.0.1:5123/callback',
  },
) {
  let answer: ((a: PasskeyHandoffAnswer) => void) | null = null
  const fake = {
    opened: [] as string[],
    starts: 0,
    cancels: 0,
    /** The browser hands back an answer, as the page would. */
    answer(a: PasskeyHandoffAnswer) {
      answer?.(a)
    },
  }
  const host: PasskeyHandoffHost = {
    async start() {
      fake.starts++
      const result = new Promise<PasskeyHandoffAnswer>((r) => (answer = r))
      return {
        back,
        open: (url) => void fake.opened.push(url),
        result,
        cancel: () => void fake.cancels++,
      }
    },
  }
  return { host, fake }
}
