import { CloudError, type PasskeyProofGiven } from '@shiro/core'

// Confirming it is the writer, before something that adds a lasting way into the account: a
// passkey, or a first password. The words for what went wrong are the same on every screen that
// asks (ProveStep.vue), so a writer reads one sentence for one thing.

/** A proof as a screen gives it: typed, or `{ passkey: true }` to open a passkey's sheet. */
export type ProofGiven = PasskeyProofGiven | { passkey: true }

/**
 * What the screen that asked for the proof makes of a refusal that is its own: the words to say
 * (null for none), and whether the proof has to be given again (`again`: an emailed code went with
 * it). Undefined: not its own, and the proof's step answers it.
 */
export type ProofAnswer = { say: string | null; again?: boolean } | undefined

/** What went wrong while proving it is the writer, in words the screens share. */
export type ProofError =
  'failed' | 'unconfirmed' | 'tooMany' | 'tooManyEmails' | 'wrong' | 'over' | 'offline'

/** Shiro Cloud's refusal, as the proof's step says it, when no step handles it itself. */
export function proofReason(e: unknown): 'failed' | 'unconfirmed' | 'tooMany' | 'offline' {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 'offline'
  if (!(e instanceof CloudError)) return 'failed'
  if (e.status === 403 && e.code === 'unconfirmed') return 'unconfirmed'
  // Too many wrong codes from the authenticator app in the hour.
  if (e.status === 429) return 'tooMany'
  return 'failed'
}

/** The words for each, from the strings the other screens already use for the same thing. */
export function proofText(t: (key: string) => string, error: ProofError): string {
  switch (error) {
    case 'tooMany':
      return t('settings.account.twoStep.tooMany')
    case 'tooManyEmails':
      return t('settings.account.confirmEmail.tooMany')
    case 'offline':
      return t('settings.account.errors.offline')
    case 'over':
      return t('settings.account.confirmEmail.expired')
    default:
      return t(`settings.account.passkeys.${error}`)
  }
}
