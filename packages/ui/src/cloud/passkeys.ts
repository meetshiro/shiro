import {
  CloudError,
  type PasskeyApp,
  type PasskeyAssertion,
  type PasskeyAttestation,
  type PasskeyCreationOptions,
  type PasskeyRequestOptions,
} from '@shiro/core'
import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  sendSignal,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'

// Passkeys: signing in with Face ID, Touch ID, Windows Hello, a phone or a security key. Shiro's
// components never run WebAuthn themselves: the host hands `Cloud` a way to run a passkey
// (`CloudOptions.passkeys`), and without one no passkey shows anywhere. The web app passes
// `browserPasskeys()` when it runs as a page; the phone shell will pass its plugin's; the desktop
// shell passes nothing, since its webview's origin can never use Shiro's RP ID. Tests pass a fake.

/**
 * Why a passkey did not come back:
 * - `aborted`: the app stopped it (a newer request took its place, or the panel went). Never said.
 * - `notAllowed`: the writer closed the sheet, or it timed out. The browser does not tell which.
 * - `exists`: making one, this provider already holds one of the account's passkeys.
 * - `failed`: anything else the browser or the device refused.
 */
export type PasskeyFailure = 'aborted' | 'notAllowed' | 'exists' | 'failed'

/** What a passkey runner throws when no passkey came back. */
export class PasskeyError extends Error {
  readonly reason: PasskeyFailure
  constructor(reason: PasskeyFailure, cause?: unknown) {
    super(`Passkey ${reason}`, { cause })
    this.name = 'PasskeyError'
    this.reason = reason
  }
}

/**
 * Why a call to a runner failed, when it is the passkey's doing rather than Shiro Cloud's: a
 * `PasskeyError`, or a WebAuthn error a runner let through. Null for anything else.
 */
export function passkeyFailure(e: unknown): PasskeyFailure | null {
  if (e instanceof PasskeyError) return e.reason
  const err = e as { name?: unknown; code?: unknown } | null
  if (!err || typeof err !== 'object') return null
  if (err.code === 'ERROR_CEREMONY_ABORTED' || err.name === 'AbortError') return 'aborted'
  if (err.name === 'NotAllowedError') return 'notAllowed'
  if (err.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED' || err.name === 'InvalidStateError')
    return 'exists'
  if (typeof err.code === 'string' && err.code.startsWith('ERROR_')) return 'failed'
  if (
    typeof err.name === 'string' &&
    ['SecurityError', 'NotSupportedError', 'ConstraintError', 'UnknownError'].includes(err.name)
  )
    return 'failed'
  return null
}

/**
 * The tries a refused emailed code has left (403 `proof` carries `left` for it): at 0 the code
 * is over and a new one has to be sent. Undefined for any other refusal, and for anything that
 * is not one.
 */
export function proofTriesLeft(e: unknown): number | undefined {
  const left = e instanceof CloudError ? e.extra?.left : undefined
  return typeof left === 'number' ? left : undefined
}

/**
 * A sheet that ends in `notAllowed` was closed by the writer, or ran out of time: the browser does
 * not say which. One closed soon after it opened says nothing; one that waited longer than this is
 * said quietly.
 */
export const PASSKEY_QUIET_MS = 30_000
/** Whether a sheet that opened at `started` and ended in `notAllowed` is worth a word. */
export const quietAfter = (started: number, now = Date.now()) => now - started >= PASSKEY_QUIET_MS

/**
 * Tells the writer's passkey provider what Shiro Cloud knows (the WebAuthn Signal API), so a
 * passkey Shiro no longer holds stops being offered. Best effort: a provider may ignore it.
 * - `unknown`: Shiro Cloud holds no passkey with this credential id (removed, or never added).
 * - `accepted`: every credential id the account holds now, under the passkeys' user id (the
 *   account's passkey handle). The provider may hide any other it holds for that user, so the
 *   list is only ever sent whole.
 * - `details`: the account's address and name, as the provider should show them.
 */
export type PasskeySignal =
  | { kind: 'unknown'; rpId: string; credentialId: string }
  | { kind: 'accepted'; rpId: string; userId: string; credentialIds: string[] }
  | { kind: 'details'; rpId: string; userId: string; name: string; displayName: string }

/** The browser's method behind each signal, which is what is tested for. */
const SIGNAL_METHOD = {
  unknown: 'signalUnknownCredential',
  accepted: 'signalAllAcceptedCredentials',
  details: 'signalCurrentUserDetails',
} as const

/**
 * How the host runs a passkey (`CloudOptions.passkeys`). Options and answers are WebAuthn's JSON,
 * as Shiro Cloud makes and takes them. Each call rejects with a `PasskeyError` when no passkey
 * comes back. Starting one request stops the one waiting before it.
 */
export interface PasskeyRunner {
  /**
   * Whether passkeys for this RP ID can run here: in a browser, the page's host is the RP ID or
   * under it, and the browser has WebAuthn. Asked once Shiro Cloud names its RP ID.
   */
  usable(rpId: string): boolean
  /** Uses a passkey, with the browser's or the system's sheet. Started by a press. */
  get(options: PasskeyRequestOptions): Promise<PasskeyAssertion>
  /** Makes a passkey. Started by a press. */
  create(options: PasskeyCreationOptions): Promise<PasskeyAttestation>
  /**
   * A request that waits in the email field's autofill (conditional mediation) until the writer
   * picks a passkey there. Absent where there is no autofill.
   */
  autofill?(options: PasskeyRequestOptions): Promise<PasskeyAssertion>
  /** Whether the autofill can be offered right now. Absent: it can, when `autofill` is there. */
  autofillAvailable?(): Promise<boolean>
  /** Stops the request that waits, if any: its promise rejects as `aborted`. */
  cancel?(): void
  /** The Signal API, where there is one. Never throws. */
  signal?(s: PasskeySignal): Promise<void>
}

/**
 * Which phone app a device's name (`CloudOptions.device`) is, or null for any other app. Shiro
 * Cloud tells a phone by the same name when it decides which origin's passkeys to take.
 */
export function passkeyAppOf(device: string): PasskeyApp | null {
  if (/\b(iPhone|iPad)\b/.test(device)) return 'ios'
  return /\bAndroid\b/.test(device) ? 'android' : null
}

/**
 * Whether a page on `host` may use passkeys of `rpId`: the host is the RP ID, or ends with a dot
 * and the RP ID. A bare suffix is not enough: `notmeetshiro.com` ends with `meetshiro.com`.
 */
export function hostUnderRpId(host: string, rpId: string): boolean {
  const h = host.toLowerCase().replace(/\.$/, '')
  const rp = rpId.toLowerCase().replace(/\.$/, '')
  if (!h || !rp) return false
  return h === rp || h.endsWith(`.${rp}`)
}

/**
 * Whether this page may run passkeys of `rpId`: the browser has WebAuthn, the page is served over
 * https (or http on localhost, which browsers hold secure), and its host is under the RP ID.
 * `window.PublicKeyCredential` alone is not the test: the shells' webviews define it on an origin
 * (`tauri://localhost`, `http://tauri.localhost`) that can never use Shiro's RP ID.
 */
export function passkeysUsableHere(
  rpId: string,
  where: Pick<Location, 'hostname' | 'protocol'> | undefined = typeof location === 'undefined'
    ? undefined
    : location,
): boolean {
  if (!where || !browserSupportsWebAuthn()) return false
  const local = where.hostname === 'localhost' || where.hostname.endsWith('.localhost')
  if (where.protocol !== 'https:' && !(where.protocol === 'http:' && local)) return false
  return hostUnderRpId(where.hostname, rpId)
}

/** The browser's WebAuthn, through `@simplewebauthn/browser`: what the web app passes as a page. */
export function browserPasskeys(): PasskeyRunner {
  const failing = (e: unknown) => new PasskeyError(passkeyFailure(e) ?? 'failed', e)
  return {
    usable: (rpId) => passkeysUsableHere(rpId),
    async get(options) {
      try {
        const optionsJSON = options as PublicKeyCredentialRequestOptionsJSON
        return (await startAuthentication({ optionsJSON })) as PasskeyAssertion
      } catch (e) {
        throw failing(e)
      }
    },
    async create(options) {
      try {
        const optionsJSON = options as PublicKeyCredentialCreationOptionsJSON
        return (await startRegistration({ optionsJSON })) as PasskeyAttestation
      } catch (e) {
        // The browser rarely says why in words a screen can use: its own are kept for a report.
        console.warn('Passkey not made:', (e as Error)?.cause ?? e)
        throw failing(e)
      }
    },
    async autofill(options) {
      try {
        const optionsJSON = options as PublicKeyCredentialRequestOptionsJSON
        return (await startAuthentication({
          optionsJSON,
          useBrowserAutofill: true,
        })) as PasskeyAssertion
      } catch (e) {
        throw failing(e)
      }
    },
    autofillAvailable: () => browserSupportsWebAuthnAutofill().catch(() => false),
    cancel: () => WebAuthnAbortService.cancelCeremony(),
    async signal(s) {
      // Tested for the method, never for the browser: Chrome and Edge 132, Safari 26, not Firefox.
      const pkc = (globalThis as unknown as { PublicKeyCredential?: Record<string, unknown> })
        .PublicKeyCredential
      if (typeof pkc?.[SIGNAL_METHOD[s.kind]] !== 'function') return
      try {
        if (s.kind === 'unknown')
          await sendSignal({
            signalName: 'unknownCredential',
            rpID: s.rpId,
            credentialID: s.credentialId,
          })
        else if (s.kind === 'accepted')
          await sendSignal({
            signalName: 'allAcceptedCredentials',
            rpID: s.rpId,
            userID: s.userId,
            allAcceptedCredentialIDs: s.credentialIds,
          })
        else
          await sendSignal({
            signalName: 'currentUserDetails',
            rpID: s.rpId,
            userID: s.userId,
            userName: s.name,
            userDisplayName: s.displayName,
          })
      } catch {
        // A signal is a hint to the provider: one that is refused changes nothing for the writer.
      }
    },
  }
}

/**
 * The one autofill request the sign-in form keeps waiting. Its challenge lasts 5 minutes, so
 * it is renewed with fresh options every 4 while the tab is shown, and once when the tab is shown
 * again. Several sign-in panels may be mounted at once (Settings, the plan page, Extras, the
 * connector window), and the browser holds one request at a time: the panel that asked last
 * holds it, and when it goes, the one before it takes it back. A request that ends without a
 * passkey is never started again at once, so nothing can loop: the next renewal starts it.
 */
export class PasskeyAutofill {
  /** The panels that want the autofill, the one that asked last at the end. */
  private owners: object[] = []
  /** Counts the requests started: an answer from one that is not the last is ignored. */
  private turn = 0
  private timer: ReturnType<typeof setInterval> | undefined
  private readonly every: number
  private readonly doc: Document | undefined
  private readonly onVisible = () => {
    if (this.doc?.visibilityState === 'visible' && this.owners.length) this.renew()
  }

  /**
   * `run` starts one request and settles once it ends: `again` when the writer picked a passkey
   * that did not sign in (a new request may wait at once), `wait` when it ended without one, and
   * `done` when the writer is signed in. `live()` says whether the request is still the one
   * wanted, for a run that waits on Shiro Cloud before it asks the browser. `cancel` stops the
   * request waiting in the browser.
   */
  constructor(
    private readonly run: (live: () => boolean) => Promise<'again' | 'wait' | 'done'>,
    private readonly cancel: () => void,
    o: { every?: number; document?: Document } = {},
  ) {
    this.every = o.every ?? 4 * 60_000
    this.doc = o.document ?? (typeof document === 'undefined' ? undefined : document)
  }

  /** Whether `owner` holds the request now. */
  holds(owner: object) {
    return this.owners.at(-1) === owner
  }

  /** `owner` wants the autofill: it takes the request, from whoever held it. */
  start(owner: object) {
    if (this.holds(owner)) return
    this.owners = [...this.owners.filter((o) => o !== owner), owner]
    if (this.owners.length === 1) this.doc?.addEventListener('visibilitychange', this.onVisible)
    this.renew()
  }

  /** `owner` no longer wants it: the request stops, or goes back to the panel before it. */
  stop(owner: object) {
    if (!this.owners.includes(owner)) return
    const held = this.holds(owner)
    this.owners = this.owners.filter((o) => o !== owner)
    if (!held) return
    if (this.owners.length) return this.renew()
    this.turn++
    clearInterval(this.timer)
    this.timer = undefined
    this.doc?.removeEventListener('visibilitychange', this.onVisible)
    this.cancel()
  }

  /** A fresh request in place of the one waiting, and the clock started again. */
  private renew() {
    clearInterval(this.timer)
    this.timer = setInterval(() => {
      // A tab nobody looks at is renewed when it is shown again (`onVisible`).
      if (this.doc && this.doc.visibilityState !== 'visible') return
      this.renew()
    }, this.every)
    const mine = ++this.turn
    const live = () => mine === this.turn && this.owners.length > 0
    void this.run(live).then(
      (r) => {
        if (!live()) return
        if (r === 'done') return this.end()
        // The writer picked a passkey that did not sign in: the autofill offers them again.
        if (r === 'again') this.renew()
      },
      () => undefined,
    )
  }

  /** Signed in: nothing waits any more, whoever asked. */
  private end() {
    this.owners = []
    this.turn++
    clearInterval(this.timer)
    this.timer = undefined
    this.doc?.removeEventListener('visibilitychange', this.onVisible)
  }
}
