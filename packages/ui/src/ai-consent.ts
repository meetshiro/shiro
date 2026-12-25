/**
 * Consent to hosted AI in a phone app from a store. Apple asks an app to say which companies a
 * person's words go to, AI included, and to have their yes before anything goes (App Review
 * Guidelines, 5.1.2). The answer is kept on this device, for each account.
 */
export type AiConsent = 'yes' | 'no'

/** The companies that run Shiro's hosted models, as the privacy policy lists them. */
export const AI_COMPANIES = 'Anthropic, OpenRouter, Replicate'

const KEY = 'shiro.aiConsent'

export function readConsents(): Record<string, AiConsent> {
  try {
    const all: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}')
    if (!all || typeof all !== 'object') return {}
    return Object.fromEntries(
      Object.entries(all).filter((e): e is [string, AiConsent] => e[1] === 'yes' || e[1] === 'no'),
    )
  } catch {
    return {}
  }
}

export function keepConsents(all: Record<string, AiConsent>) {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(all))
  } catch {
    // Without storage the answer lasts for the session, and is asked again.
  }
}
