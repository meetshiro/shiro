import type { PasskeyHandoffBack } from '@shiro/core'

// A passkey handed to the system browser, for a host whose own origin can never use Shiro's RP ID:
// the desktop app's webview and the browser extension. The app keeps a verifier and sends only
// its SHA-256; the web app's page (`#/passkey/<id>`) runs the passkey and hands a one-time code
// back to the app alone, by an address on the writer's own computer or by a message to the
// extension; the app then trades the code and the verifier for its session (RFC 8252 with PKCE).
// Someone who starts a handoff and sends a writer its link gets nothing: the code goes to the
// writer's own app, which never asked for it. That holds only while the code is never shown, so
// no screen ever shows it to be typed.

/** How long a handoff lasts on Shiro Cloud, and how long the app waits for its answer. */
export const HANDOFF_MS = 5 * 60_000

/**
 * What the host hands back once the page has run the passkey: `h`, the handoff's id, and `code`,
 * the one-time code. An answer whose `h` is not the handoff's own is ignored.
 */
export interface PasskeyHandoffAnswer {
  h: string
  code: string
}

/**
 * How a host that cannot run passkeys itself hands one to the system browser
 * (`CloudOptions.passkeyHandoff`). `start` makes ready the way back and says what it is: a
 * loopback address the host listens on (the desktop app), or the extension's id. `open` opens the
 * page in the system browser. `result` settles with the first answer that comes back, and never
 * rejects for a wait that simply ends: the app times out on its own. `cancel` stops listening,
 * where the host can.
 */
export interface PasskeyHandoffHost {
  start(): Promise<{
    back: PasskeyHandoffBack
    open(url: string): void
    result: Promise<PasskeyHandoffAnswer>
    cancel?(): void
  }>
}

const b64url = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The SHA-256 of a verifier, as Shiro Cloud takes it: base64url of the digest of its text. */
export async function handoffChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  return b64url(new Uint8Array(digest))
}

/**
 * A fresh verifier (32 random bytes, base64url) and its challenge. The verifier stays in the app
 * until the handoff is finished.
 */
export async function handoffPair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)))
  return { verifier, challenge: await handoffChallenge(verifier) }
}

/** The hosts that are this computer, as a page may name them in an address. */
const THIS_COMPUTER = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * The address the page sends the code to, with `h` and `code` added to its query, or null when
 * it is not an address on this computer: plain http to 127.0.0.1, localhost or [::1], on a port,
 * with no user name or password. Checked here whatever Shiro Cloud said, so the code never leaves
 * the writer's computer from this page.
 */
export function loopbackReturn(address: string, answer: PasskeyHandoffAnswer): string | null {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' || !THIS_COMPUTER.has(url.hostname) || !url.port) return null
  if (url.username || url.password) return null
  url.searchParams.set('h', answer.h)
  url.searchParams.set('code', answer.code)
  return url.href
}

interface ChromeRuntime {
  sendMessage(id: string, message: unknown, answer: (reply: unknown) => void): void
  lastError?: unknown
}

/** How long the page waits for the extension to answer its message. */
const EXTENSION_MS = 10_000

/**
 * Hands the code to the extension (`chrome.runtime.sendMessage`, which Chrome gives a page only
 * when an extension lists it as externally connectable). True once the extension answered with
 * anything; false when the browser has no way to send it, or the extension did not answer.
 */
export function tellExtension(
  id: string,
  answer: PasskeyHandoffAnswer,
  runtime: ChromeRuntime | undefined = (globalThis as { chrome?: { runtime?: ChromeRuntime } })
    .chrome?.runtime,
): Promise<boolean> {
  if (typeof runtime?.sendMessage !== 'function') return Promise.resolve(false)
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), EXTENSION_MS)
    try {
      runtime.sendMessage(id, { shiroPasskey: { h: answer.h, code: answer.code } }, (reply) => {
        clearTimeout(timer)
        // Read, so Chrome does not log it as unchecked: no extension there, or none that answered.
        resolve(!runtime.lastError && reply !== undefined)
      })
    } catch {
      clearTimeout(timer)
      resolve(false)
    }
  })
}

/**
 * The desktop app's handoff, built on the loopback address it already has for a connector's
 * sign-in (`Backend.oauth`): the page navigates to it with `h` and `code` in the query.
 */
export function loopbackHandoff(oauth: {
  start(): Promise<{
    redirect: string
    open(url: string): void
    result: Promise<Record<string, string>>
    cancel?(): void
  }>
}): PasskeyHandoffHost {
  return {
    async start() {
      const r = await oauth.start()
      return {
        back: { loopback: r.redirect },
        open: (url) => r.open(url),
        result: r.result.then((q) => ({ h: q.h ?? '', code: q.code ?? '' })),
        cancel: () => r.cancel?.(),
      }
    },
  }
}
