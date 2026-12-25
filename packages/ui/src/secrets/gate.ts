import { reactive } from 'vue'
import { SecretLockedError, type SecretAccess, type Secrets } from '../backend/types'

/**
 * The keychain gate (docs: keychain access). On macOS the system asks for the Mac's password before
 * Shiro may read its keychain item. That dialog must never come as a surprise: the backend refuses
 * every read that would show it ("needs-approval"), and this gate explains first, in Shiro's own
 * dialog (SecretAccessDialog), and only then asks the backend to unlock.
 *
 * - `ask: false` (launch, background jobs): a locked secret throws SecretLockedError, no dialog.
 * - `ask: true` (a writer's action): the dialog opens; Continue unlocks and the call is retried.
 *
 * Nothing asks again on its own after the writer said Not now or Deny: the next ask comes only
 * from another action of theirs. The state is a plain reactive object, not a store, because the
 * Cloud client is made before Pinia.
 */
export const secretGate = reactive({
  /** The dialog is open, waiting for Continue or Not now. */
  open: false,
  /** How the last ask ended, for the rows that say "macOS did not open the keychain". */
  last: null as SecretAccess | null,
  /** Counts unlocks that worked, so views can read again. */
  unlocked: 0,
  /** The writer chose "Keep keys in a file instead" in the dialog: You › Keys takes it up. */
  toFile: false,
})

let answer: ((yes: boolean) => void) | null = null
const listeners = new Set<() => void>()
/** The gate the dialog's buttons and Try again rows use: the app has one. */
let current: { ask: () => Promise<SecretAccess> } | null = null

/** The dialog's buttons. */
export function answerSecretAccess(yes: boolean) {
  const a = answer
  answer = null
  secretGate.open = false
  a?.(yes)
}

/** Called after each unlock that worked (Cloud restores, keys reload). Returns an unsubscribe. */
export function onSecretsUnlocked(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/**
 * Explains, then opens the keychain: for Continue on a notice and Try again on a row. Resolves
 * with 'ok' when the secrets can be used; without a gate (no keychain to open) that is at once.
 */
export function requestSecretAccess(): Promise<SecretAccess> {
  return current ? current.ask() : Promise.resolve('ok')
}

/** True when the app has a keychain gate (the macOS desktop app). */
export function hasSecretGate() {
  return current !== null
}

function locked(e: unknown): e is SecretLockedError {
  return e instanceof SecretLockedError && (e.access === 'needs-approval' || e.access === 'denied')
}

export function withSecretGate(inner: Secrets): Secrets {
  const unlock = inner.unlock?.bind(inner)
  if (!unlock) return inner

  // One dialog and one unlock for every caller asking at the same time.
  let asking: Promise<SecretAccess> | null = null
  function ask(): Promise<SecretAccess> {
    asking ??= (async () => {
      try {
        const yes = await new Promise<boolean>((resolve) => {
          answer = resolve
          secretGate.open = true
        })
        if (!yes) return 'needs-approval' as const
        const a = await unlock!().catch(() => 'unavailable' as const)
        secretGate.last = a
        if (a === 'ok') {
          secretGate.unlocked++
          for (const cb of [...listeners]) {
            try {
              cb()
            } catch {
              // A listener's trouble is its own.
            }
          }
        }
        return a
      } finally {
        asking = null
      }
    })()
    return asking
  }

  /** Runs `fn`; when the keychain is locked and the writer acted, explains, unlocks, retries. */
  async function gated<T>(fn: () => Promise<T>, mayAsk: boolean): Promise<T> {
    try {
      return await fn()
    } catch (e) {
      if (!locked(e) || !mayAsk) throw e
      const a = await ask()
      if (a !== 'ok') throw new SecretLockedError(a)
      return fn()
    }
  }

  const gate: Secrets = {
    ...(inner.safe ? { safe: true } : {}),
    get: (name, opts) => gated(() => inner.get(name, opts), opts?.ask ?? false),
    set: (name, value, opts) => gated(() => inner.set(name, value, opts), opts?.ask ?? true),
    remove: (name) => gated(() => inner.remove(name), true),
    ...(inner.status ? { status: inner.status.bind(inner) } : {}),
    unlock: ask,
    ...(inner.move ? { move: inner.move.bind(inner) } : {}),
  }
  current = { ask }
  return gate
}

/** Whether an error means "locked", not "missing": the caller keeps what it has. */
export function isSecretLocked(e: unknown): e is SecretLockedError {
  return e instanceof SecretLockedError
}

/** Test helper: forgets the app's gate and listeners. */
export function resetSecretGate() {
  current = null
  answer = null
  listeners.clear()
  Object.assign(secretGate, { open: false, last: null, unlocked: 0, toFile: false })
}
