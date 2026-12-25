import { computed, ref, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAccountStore } from '../stores/account'

// Creating an account and signing in take the same steps, so the sign-in page and the signed-out
// Profile only change their words between the two modes. A browser (or desktop app) that has
// signed in before opens on Sign in. Under Create account the password is a new one.
// While a sign-in is awaited the words say what to do next instead: check the email (for a link
// that signs in, or one that also sets a password chosen again), or finish in the browser. And when the email's link opened a browser that did not ask for it, they ask
// whether to sign in here, naming the address.

/** Set once this browser has signed in, so the next visit opens on Sign in. */
const RETURNING = 'shiro.returning'

export type SignInMode = 'join' | 'return'

function returning() {
  try {
    return localStorage.getItem(RETURNING) === '1'
  } catch {
    return false
  }
}

/**
 * `opening`: the email's link is being taken in this very tab (the web). `asking`: the link
 * opened a browser that did not ask for it, and waits for the person to choose.
 */
export function useSignInMode(
  initial?: SignInMode,
  opening?: Ref<boolean>,
  asking?: Ref<{ email: string } | null>,
) {
  const account = useAccountStore()
  const { t } = useI18n()
  const mode = ref<SignInMode>(initial ?? (returning() ? 'return' : 'join'))
  /** The heading and the line under it; `key` changes when the words do, for their crossing. */
  const words = computed(() => {
    const page = (key: string, hint = `${key}Hint`, named?: Record<string, unknown>) => ({
      key,
      title: t(`settings.account.page.${key}`),
      hint: hint ? t(`settings.account.page.${hint}`, named ?? {}) : '',
    })
    const w = account.waiting
    if (opening?.value) return page('opening', '')
    if (asking?.value) return page('confirm', 'confirmHint', { email: asking.value.email })
    // The address is proven; an account with two-step sign-in is asked for its second step.
    if (w && account.secondStep) return page('second')
    if (w?.method === 'email')
      return page('check', w.password ? 'checkPasswordHint' : 'checkHint', { email: w.email })
    if (w) return page('browser')
    return page(mode.value)
  })
  function toggle() {
    mode.value = mode.value === 'join' ? 'return' : 'join'
    account.error = null
  }
  /** Opening the password keeps the mode: a new account can have one too. */
  function onPassword(open: boolean) {
    if (open) account.error = null
  }
  watch(
    () => account.account,
    (a) => {
      if (!a) return
      // Signed in on this very page: once signed out again it opens on Sign in, as the next
      // visit would. It stayed on Create account, where there is no passkey button.
      mode.value = 'return'
      try {
        localStorage.setItem(RETURNING, '1')
      } catch {
        // Private windows: the next visit opens on Create account, which works just as well.
      }
    },
    { immediate: true },
  )
  return { mode, words, toggle, onPassword }
}
