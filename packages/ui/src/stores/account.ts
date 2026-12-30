import {
  CloudError,
  copyTree,
  documentToSeries,
  HUMAN_CODE,
  parseSeriesFile,
  seriesToDocument,
  SERIES_FILE,
  SERIES_ROOTS,
  twoStepAuthenticator,
  typeOf,
  writeSeriesFile,
} from '@shiro/core'
import type {
  ProjectType as CloudProjectType,
  Account,
  DeletedCloudProject,
  Device,
  InviteForMe,
  PasskeyInfo,
  PasskeyList,
  PasskeyProof,
  PasskeyProofGiven,
  ProjectSummary,
  SharedOwnedProject,
  SharedProjectChoices,
  SignInMethod,
  TwoStepStatus,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { ACCOUNT_KEY, SECOND_OPTIONS_FRESH, type SyncStatus } from '../cloud/cloud'
import { passkeyFailure, PasskeyAutofill } from '../cloud/passkeys'
import { saveEverything } from '../composables/saving'
import { useEncryptionStore } from './encryption'
import { useWorkspaceStore } from './workspace'

/** How long Later keeps the card that asks to confirm the address away. */
const CONFIRM_LATER_MS = 24 * 60 * 60 * 1000
const CONFIRM_LATER_KEY = 'shiro.confirmEmailLater'
function readConfirmLater(): number {
  try {
    const until = Number(globalThis.localStorage?.getItem(CONFIRM_LATER_KEY))
    // A time further off than a day is not one Later set (a clock put back): ask again.
    return until > Date.now() && until <= Date.now() + CONFIRM_LATER_MS ? until : 0
  } catch {
    return 0
  }
}

/**
 * The writer's account (spec section 12): optional on desktop, where guests have local projects
 * only. Signing in happens in the browser and the app collects the session, so it works the same
 * on desktop, web and phone.
 */
export const useAccountStore = defineStore('account', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const cloud = backend.cloud ?? null

  const account = computed(() => cloud?.state.account ?? null)
  const sync = computed(() => cloud?.state.sync ?? null)
  /**
   * A book's sync, as the account button and its menu show it: 'local' for a book kept on this
   * computer, else the cloud's own state once this book is open here. Null while it is not (still
   * opening, failed to open, locked, signed out): the cloud then holds no state for this book, or
   * another book's, and showing either kept a "Connecting" dot up that nothing would clear.
   */
  function syncOf(p: Pick<ProjectSummary, 'id' | 'storage'> | null | undefined): {
    status: SyncStatus | 'local' | null
    waiting: number
  } {
    if (p?.storage !== 'cloud') return { status: 'local', waiting: 0 }
    const s = sync.value
    return s?.id === p.id ? { status: s.status, waiting: s.waiting } : { status: null, waiting: 0 }
  }
  const offlineMode = computed(() => cloud?.state.offlineMode ?? false)
  /**
   * Offline mode is a desktop switch: there the app and its books live on the computer. The web
   * app is served by Shiro's servers and its device copy is only the browser's storage, which a
   * browser may clear, so it follows the network by itself and offers no switch (nor do phones,
   * as on Settings › Privacy). The in-memory preview keeps it for the tests.
   */
  const offlineModeAvailable = !!cloud && (backend.kind === 'desktop' || !!backend.demo)
  const initials = computed(() => {
    const a = account.value
    if (!a) return ''
    const words = (a.name || a.email.split('@')[0]!).split(/[\s._-]+/).filter(Boolean)
    return (
      (words.length > 1 ? words[0]![0]! + words[1]![0]! : (words[0] ?? '?').slice(0, 2)) ?? '?'
    ).toUpperCase()
  })

  /**
   * A sign-in in progress. `here`: the provider's page is taking this very tab (the web), so
   * there is nothing to wait for on this page.
   */
  const pending = ref<null | {
    /** `passkey`: a passkey handed to the system browser (the desktop app), awaited here. */
    method: SignInMethod | 'passkey'
    email?: string
    code?: string
    here?: boolean
    /** The sign-in sets a password chosen again: the wait says what the email confirms. */
    password?: boolean
    /**
     * Shiro Cloud has the sign-in. Before that, the web's human check may still want a click in
     * the form, so the form must still take one.
     */
    started?: boolean
  }>(null)
  /**
   * The address is proven and the account has two-step sign-in: the wait asks for the code of
   * the writer's authenticator app, whichever way the sign-in was asked.
   */
  const secondStep = computed(() => !!pending.value && !!cloud?.state.secondStep)
  /** The sign-in the writer finishes somewhere else, or with a code typed here, while this window waits. */
  const waiting = computed(() =>
    pending.value && (!pending.value.here || secondStep.value) ? pending.value : null,
  )
  const error = ref<
    | null
    | 'failed'
    | 'expired'
    | 'offline'
    | 'waiting'
    | 'password'
    | 'email'
    | 'tooMany'
    | 'code'
    | 'second'
    | 'weak'
    | 'current'
    | 'twoStep'
    | 'exists'
    | 'codeLimit'
    | 'human'
    | 'passkeyUnknown'
    | 'passkeyFailed'
    | 'secondPasskey'
    | 'passkeyOff'
    | 'handoffExpired'
  >(null)
  const devices = shallowRef<Device[]>([])
  /** Co-author invites waiting for this account. */
  const invites = shallowRef<InviteForMe[]>([])
  /** The writer's cloud projects in Recently deleted (docs/trash.md), the last deleted first. */
  const deletedProjects = shallowRef<DeletedCloudProject[]>([])
  let abort: AbortController | null = null
  /** What the last email sign-in was asked with, so a fresh email goes out the same way. */
  // The password stays in memory only, for a fresh email of the same sign-in.
  let lastAsk: {
    newsletter: boolean
    locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    password?: string
  } | null = null

  async function restore() {
    if (!cloud || cloud.state.ready) return
    await cloud.restore()
    if (cloud.signedIn) await workspace.refresh()
  }

  /** What went wrong, in the words the sign-in form has for it. */
  function failure(e: unknown) {
    if (!cloud?.state.online) return 'offline'
    if (e instanceof CloudError && e.code === 'email') return 'email'
    if (e instanceof CloudError && e.code === 'weak') return 'weak'
    if (e instanceof CloudError && e.code === 'two_step') return 'twoStep'
    if (e instanceof CloudError && e.code === 'current') return 'current'
    if (e instanceof CloudError && e.code === 'exists') return 'exists'
    // So many wrong codes at this address today that the code is no longer taken: the link is.
    if (e instanceof CloudError && e.code === 'code_limit') return 'codeLimit'
    // The browser's human check (Turnstile) was missing or failed.
    if (e instanceof CloudError && e.code === HUMAN_CODE) return 'human'
    if (e instanceof CloudError && e.status === 429) return 'tooMany'
    return 'failed'
  }

  /** Waits for the sign-in `started` returns, and settles what the form shows. */
  async function wait(started: (signal: AbortSignal) => Promise<Account | null>) {
    if (!cloud) return
    const mine = new AbortController()
    abort = mine
    try {
      const a = await started(mine.signal)
      if (a) {
        if (lastAsk) lastAsk.password = undefined
        await workspace.refresh()
        await loadDevices()
      } else if (!mine.signal.aborted) {
        error.value = 'expired'
        // Over: the password it would have set is not kept for a sign-in that cannot use it.
        if (lastAsk) lastAsk.password = undefined
      }
    } catch (e) {
      if (!mine.signal.aborted) {
        error.value = failure(e)
        if (lastAsk) lastAsk.password = undefined
      }
    } finally {
      // A newer sign-in may have taken the form meanwhile: it is not this one's to clear.
      if (abort === mine) pending.value = null
    }
  }

  async function signIn(
    method: SignInMethod,
    opts: {
      email?: string
      newsletter: boolean
      locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      password?: string
    },
  ) {
    if (!cloud) return
    abort?.abort()
    error.value = null
    const here = method !== 'email' && !!backend.signInHere
    if (method === 'email')
      lastAsk = { newsletter: opts.newsletter, locale: opts.locale, password: opts.password }
    pending.value = {
      method,
      email: opts.email,
      here,
      ...(method === 'email' && opts.password ? { password: true } : {}),
    }
    await wait((signal) =>
      cloud.signIn(
        method,
        {
          ...opts,
          here,
          open: (url) => {
            if (backend.signInHere) backend.signInHere(url)
            else if (backend.openExternal) backend.openExternal(url)
            else window.open(url, '_blank')
          },
          started: (p) => {
            if (pending.value) pending.value = { ...pending.value, code: p.code, started: true }
          },
        },
        signal,
      ),
    )
  }

  /**
   * A fresh email for the sign-in being waited for: a new code and a new link, the old ones
   * over. Not awaited: the wait it starts lasts until the sign-in ends.
   */
  function resend(locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
    const w = pending.value
    if (!w || w.method !== 'email' || !w.email) return
    void signIn('email', {
      email: w.email,
      newsletter: lastAsk?.newsletter ?? false,
      locale: lastAsk?.locale ?? locale,
      password: lastAsk?.password,
    })
  }

  /**
   * Waits again for a sign-in asked before this window was loaded: the app was closed, or the
   * page reloaded, while the email was on its way.
   */
  async function resume() {
    if (!cloud || pending.value || cloud.signedIn) return
    const p = cloud.pendingSignIn
    if (!p || p.here) return
    error.value = null
    pending.value = {
      method: p.method,
      email: p.email,
      code: p.code,
      ...(p.password ? { password: true } : {}),
    }
    await wait((signal) => cloud.resumeSignIn(signal))
  }

  /**
   * The code from the email, typed in the wait: signs in here. A wrong code is said and may be
   * typed again; a sign-in that is over goes back to the form.
   */
  async function enterCode(code: string) {
    if (!cloud || !pending.value) return
    error.value = null
    try {
      const r = await cloud.signInWithCode(code)
      // The address is proven; the wait now asks for the second step.
      if (r === 'second') return
      if (r && 'left' in r) error.value = 'code'
      else if (r) {
        await workspace.refresh()
        await loadDevices()
      } else {
        cancel()
        error.value = 'expired'
      }
    } catch (e) {
      error.value = failure(e)
    }
  }

  /**
   * The second step, typed in the wait: a code from the authenticator app, or a recovery code.
   * A wrong one is said and may be typed again; a sign-in that is over goes back to the form.
   */
  async function enterSecondStep(code: string) {
    if (!cloud || !pending.value) return
    // The code typed: a passkey waiting in the browser is no longer wanted.
    stopHandoff()
    error.value = null
    try {
      const r = await cloud.signInSecondStep(code)
      if (r && 'left' in r) error.value = 'second'
      else if (r) {
        await workspace.refresh()
        await loadDevices()
      } else {
        cancel()
        error.value = 'expired'
      }
    } catch (e) {
      error.value = failure(e)
    }
  }

  // ------------------------------------------------------------------------------------ passkeys
  /**
   * This app offers passkeys: its host runs them, Shiro Cloud names an RP ID, and the page
   * may use it. Asked by `checkPasskeys`, which a host without passkeys answers with no request.
   */
  const passkeysShow = computed(() => !!cloud?.state.passkeys)
  async function checkPasskeys() {
    return (await cloud?.checkPasskeys()) ?? false
  }
  /** The second step asked here may be a passkey, and this app can run one. */
  const secondPasskey = computed(
    () => secondStep.value && !!cloud?.state.secondPasskey && passkeysShow.value,
  )
  /** The link page's second step may be a passkey, and this app can run one. */
  const linkPasskey = computed(() => !!cloud?.state.secondPasskey && passkeysShow.value)
  /**
   * The second step asked may be the authenticator's code. False for an account with two-step
   * sign-in by passkeys alone: a passkey, or a recovery code.
   */
  const secondAuthenticator = computed(() => cloud?.state.secondAuthenticator !== false)
  /**
   * While the second step may be a passkey this app runs, its options are fetched ahead and kept
   * fresh, so a press opens the sheet with nothing to wait for: Safari opens none after a
   * network round trip. `link`: the email's link opened in this browser, else the sign-in asked.
   */
  let preparing: ReturnType<typeof setInterval> | undefined
  function keepSecondPasskeyReady(link?: string | null) {
    clearInterval(preparing)
    preparing = undefined
    if (link === null || !cloud) return
    void cloud.prepareSecondPasskey(link)
    preparing = setInterval(() => void cloud.prepareSecondPasskey(link), SECOND_OPTIONS_FRESH / 2)
  }
  watch(secondPasskey, (on) => keepSecondPasskeyReady(on ? undefined : null), { immediate: true })

  /**
   * Signs in with a passkey alone: the button's sheet, or the email field's autofill. Says what
   * the autofill does next: `done` once signed in, `again` when the writer picked a passkey that
   * did not sign in (the autofill offers them again), `wait` otherwise. A sheet the writer closed
   * says nothing; neither does the autofill when it could not start.
   */
  async function signInWithPasskey(
    locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja',
    o: { autofill?: boolean; live?: () => boolean } = {},
  ): Promise<'done' | 'again' | 'wait'> {
    if (!cloud) return 'wait'
    if (!o.autofill) error.value = null
    try {
      const r = await cloud.signInWithPasskey({
        locale,
        autofill: o.autofill,
        live: o.live,
        // Loaded here, so Settings finds the list the provider was told about.
        accepted: loadPasskeys,
      })
      if (r === 'unknown') {
        error.value = 'passkeyUnknown'
        return 'again'
      }
      if (!r) return 'wait'
      error.value = null
      await workspace.refresh()
      await loadDevices()
      return 'done'
    } catch (e) {
      const why = passkeyFailure(e)
      if (why === 'aborted' || why === 'notAllowed') return 'wait'
      if (why) {
        if (!o.autofill) error.value = 'passkeyFailed'
        return 'wait'
      }
      if (e instanceof CloudError && e.status === 400 && e.code === 'passkey') {
        error.value = 'passkeyFailed'
        return 'again'
      }
      // A passkey whose sign counter went back cannot be used at all: said the same way, and the
      // autofill waits for its next renewal rather than offer it again at once.
      if (e instanceof CloudError && e.status === 400 && e.code === 'passkey_cloned') {
        error.value = 'passkeyFailed'
        return 'wait'
      }
      if (!o.autofill) error.value = failure(e)
      return 'wait'
    }
  }

  /**
   * The one autofill request every sign-in panel shares (PasskeyAutofill): the panel shown last
   * holds it, renewed before its challenge runs out.
   */
  let autofillLocale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en'
  const autofill = new PasskeyAutofill(
    (live) => signInWithPasskey(autofillLocale, { autofill: true, live }),
    () => cloud?.cancelPasskey(),
  )
  /** Whether the email field's autofill can offer passkeys here (the browser's conditional UI). */
  async function passkeyAutofill() {
    return (await cloud?.passkeyAutofill()) ?? false
  }
  /** A sign-in panel wants the email field's autofill to offer passkeys. */
  function startAutofill(owner: object, locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja') {
    if (!cloud?.state.passkeys) return
    autofillLocale = locale
    autofill.start(owner)
  }
  /** The panel went, or the writer pressed another way in. */
  function stopAutofill(owner: object) {
    autofill.stop(owner)
  }

  /**
   * The second step with one of the account's passkeys, pressed in the wait. A sheet the writer
   * closed says nothing; a passkey that did not verify is said, and the code is still there.
   */
  async function enterSecondStepWithPasskey() {
    if (!cloud || !pending.value) return
    error.value = null
    try {
      const r = await cloud.secondStepWithPasskey()
      if (r && 'left' in r) {
        error.value = 'secondPasskey'
        void cloud.prepareSecondPasskey()
      } else if (r) {
        await workspace.refresh()
        await loadDevices()
      } else {
        cancel()
        error.value = 'expired'
      }
    } catch (e) {
      const why = passkeyFailure(e)
      // Options for another press: those just used are spent.
      if (secondPasskey.value) void cloud.prepareSecondPasskey()
      if (why === 'aborted' || why === 'notAllowed') return
      // The account no longer holds a passkey: the button is gone, and the code is still there.
      if (e instanceof CloudError && e.status === 409 && e.code === 'none') return
      if (why || (e instanceof CloudError && e.code === 'passkey')) error.value = 'secondPasskey'
      else error.value = failure(e)
    }
  }

  // ----------------------------------------------------------------------------- passkey handoff
  /**
   * This app hands passkeys to the system browser, on the web app's own page: its host runs none
   * itself (the desktop app). Known without asking Shiro Cloud, which is asked only on a press.
   */
  const handoffShow = !!cloud?.passkeyHandoff
  /** The second step asked here may be a passkey, which this app hands to the browser. */
  const secondHandoff = computed(
    () => secondStep.value && !!cloud?.state.secondPasskey && handoffShow,
  )
  /** What waits for the browser now: a sign-in, or the second step of one. */
  const handoff = ref<null | 'sign-in' | 'second'>(null)
  /** The panel that pressed: its going stops the wait it started, and no other panel's. */
  let handoffOwner: object | null = null
  /** Counts the handoffs started: one that was replaced or stopped settles nothing. */
  let handoffTurn = 0
  /** What Shiro Cloud refused in a handoff, in the form's words. */
  function handoffFailure(e: unknown) {
    if (e instanceof CloudError && e.status === 503 && e.code === 'not_set_up') return 'passkeyOff'
    // The code or the verifier was not the right one: that handoff is over, a press starts another.
    if (e instanceof CloudError && e.status === 400 && e.code === 'handoff') return 'passkeyFailed'
    return failure(e)
  }

  /**
   * Signs in with a passkey in the system browser: the page opens there, and this window waits in
   * the provider's words until it answers. A wait that runs out says nothing; Cancel stops it.
   */
  async function signInByHandoff(owner?: object) {
    if (!cloud) return
    abort?.abort()
    cloud.cancelHandoff()
    error.value = null
    const mine = new AbortController()
    abort = mine
    const turn = ++handoffTurn
    handoff.value = 'sign-in'
    handoffOwner = owner ?? null
    pending.value = { method: 'passkey', started: true }
    try {
      const r = await cloud.signInByHandoff(mine.signal)
      if (r === 'expired') error.value = 'handoffExpired'
      else if (r) {
        await workspace.refresh()
        await loadDevices()
      }
    } catch (e) {
      if (!mine.signal.aborted && turn === handoffTurn) error.value = handoffFailure(e)
    } finally {
      if (turn === handoffTurn) {
        handoff.value = null
        handoffOwner = null
      }
      if (abort === mine) pending.value = null
    }
  }

  /**
   * The second step with a passkey in the system browser, pressed in the wait. The code stays
   * under it and still works; typing it stops the handoff. A second press starts a new one.
   */
  async function enterSecondStepByHandoff(owner?: object) {
    if (!cloud || !pending.value) return
    error.value = null
    const turn = ++handoffTurn
    handoff.value = 'second'
    handoffOwner = owner ?? null
    try {
      const r = await cloud.secondStepByHandoff()
      if (turn !== handoffTurn) return
      if (r === 'expired') {
        cancel()
        error.value = 'expired'
      } else if (r) {
        await workspace.refresh()
        await loadDevices()
      }
    } catch (e) {
      if (turn !== handoffTurn) return
      const why = handoffFailure(e)
      error.value = why === 'passkeyFailed' ? 'secondPasskey' : why
    } finally {
      if (turn === handoffTurn) {
        handoff.value = null
        handoffOwner = null
      }
    }
  }

  /**
   * Stops the handoff that waits: Cancel, another way in, or the panel that pressed went
   * (`owner`). A sign-in by handoff goes back to the form; a second step stays on its code.
   */
  function stopHandoff(owner?: object) {
    if (!handoff.value || (owner && handoffOwner !== owner)) return
    if (handoff.value === 'sign-in') return cancel()
    handoffTurn++
    handoff.value = null
    handoffOwner = null
    cloud?.cancelHandoff()
  }

  /** The account's passkeys, as Settings › Profile shows them; null until known, or unknown here. */
  const passkeyList = shallowRef<PasskeyList | null>(null)
  /**
   * Asks Shiro Cloud for the list again. The list as it came, or null when it could not be asked
   * (the one shown before is then kept).
   */
  async function loadPasskeys(): Promise<PasskeyList | null> {
    if (!cloud?.reachable) return null
    try {
      return (passkeyList.value = await cloud.passkeys())
    } catch {
      return null
    }
  }
  /**
   * The account's passkeys or its proofs changed under the screen (on another device): the
   * account, which counts them, and the list are asked again.
   */
  async function passkeysChanged() {
    await cloud?.refreshAccount().catch(() => undefined)
    await loadPasskeys()
  }
  /** Adds a passkey with the proof given; the list and the account follow. */
  /**
   * Adds a passkey. With a screen's `hold` and no options held yet, only the proof is taken and
   * null comes back: the browser's sheet opens on the next press (the screen's Add a passkey),
   * since one asked for after the proof's round trip has no press behind it and Safari refuses it.
   */
  async function addPasskey(
    proof: PasskeyProofGiven | { passkey: true },
    hold?: Parameters<NonNullable<typeof cloud>['addPasskey']>[1],
  ): Promise<PasskeyInfo | null> {
    if (hold && !hold.options) {
      await cloud!.passkeyAddOptions(proof, hold)
      return null
    }
    const info = await cloud!.addPasskey(proof, hold)
    await loadPasskeys()
    return info
  }
  /** Emails a code that proves it is the writer, for an account without two-step sign-in. */
  function sendPasskeyCode() {
    return cloud!.api.sendPasskeyCode()
  }
  async function renamePasskey(id: string, name: string) {
    const info = await cloud!.renamePasskey(id, name)
    const list = passkeyList.value
    if (list)
      passkeyList.value = { ...list, passkeys: list.passkeys.map((p) => (p.id === id ? info : p)) }
    return info
  }
  async function removePasskey(id: string) {
    // Its credential id, from the list shown, lets the provider be told it is gone.
    const credentialId = passkeyList.value?.passkeys.find((p) => p.id === id)?.credentialId
    await cloud!.removePasskey(id, credentialId)
    await loadPasskeys()
  }

  /**
   * The email's link, opened in the browser that asked for it (the web): signs in at once, or,
   * for an account with two-step sign-in, leaves the wait asking for the second step
   * (`second`). False when this browser did not ask for it: the sign-in page then asks before
   * signing in here.
   */
  async function claim(link: string): Promise<boolean | 'second'> {
    if (!cloud) return false
    if (!cloud.signedIn) {
      const r = await cloud.claimSignIn(link).catch(() => null)
      if (!r) return false
      if (r === 'second') {
        const p = cloud.pendingSignIn
        if (!pending.value && p) pending.value = { method: p.method, email: p.email }
        return 'second'
      }
    }
    await workspace.refresh()
    await loadDevices()
    return true
  }

  /** The address an emailed link signs in, in a browser that did not ask for it; null when over. */
  async function linkOwner(link: string): Promise<string | null> {
    return (await cloud?.signInLinkOwner(link).catch(() => null)) ?? null
  }

  /**
   * Signs this browser in with the email's link, once the person chose to. False when the link
   * is over, said in the form's words.
   */
  async function enterWithLink(
    link: string,
    step?: string | { passkey: true },
  ): Promise<boolean | 'second'> {
    if (!cloud) return false
    error.value = null
    try {
      const r = await cloud.enterWithLink(link, step)
      // An account with two-step sign-in: the page asks for the code, then sends the link again.
      if (r === 'second') return 'second'
      if (r && 'left' in r) {
        error.value = typeof step === 'object' ? 'secondPasskey' : 'second'
        return 'second'
      }
      if (!r) {
        error.value = 'expired'
        return false
      }
    } catch (e) {
      // The passkey's sheet closed: the page stays on the second step, and says nothing.
      const why = passkeyFailure(e)
      if (why === 'aborted' || why === 'notAllowed') return 'second'
      // The account no longer holds a passkey: the page stays on the code, which still works.
      if (e instanceof CloudError && e.status === 409 && e.code === 'none') return 'second'
      if (why || (e instanceof CloudError && e.code === 'passkey')) {
        error.value = 'secondPasskey'
        return 'second'
      }
      error.value = failure(e)
      return false
    }
    // Another sign-in this browser was waiting for is beside the point now.
    cancel()
    await workspace.refresh()
    await loadDevices()
    return true
  }

  /** Another window of this app signed in: this one follows, and stops waiting. */
  async function adopt() {
    if (!cloud || cloud.signedIn || !(await cloud.adopt())) return
    await workspace.refresh()
    await loadDevices()
  }
  if (cloud && typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key === ACCOUNT_KEY && e.newValue) void adopt()
    })
    // Back from the provider's page without finishing (the web): the form again, not a wait.
    window.addEventListener('pageshow', (e) => {
      if (e.persisted && pending.value?.here) cancel()
    })
  }
  watch(account, (a) => {
    if (!a || !pending.value) return
    abort?.abort()
    pending.value = null
  })

  /**
   * A password is on its way to Shiro Cloud, to sign in or to make an account. Nothing waits for
   * an email, so `pending` stays empty, but the web's human check may still want a click first.
   */
  const passwordTry = shallowRef<AbortController | null>(null)
  const passwordSent = computed(() => !!passwordTry.value)
  /**
   * One password at a time: sent again or cancelled, the one before is given up, unsaid. Whether
   * it signed in here; `failed` settles what went wrong.
   */
  async function withPassword(
    send: (signal: AbortSignal) => Promise<unknown>,
    failed: (e: unknown) => unknown,
  ): Promise<boolean> {
    abort?.abort()
    const mine = new AbortController()
    abort = mine
    passwordTry.value = mine
    // A newer one may be on its way: it is not this one's to clear.
    const settled = () => {
      if (passwordTry.value === mine) passwordTry.value = null
    }
    error.value = null
    try {
      await send(mine.signal)
      return true
    } catch (e) {
      settled()
      if (!mine.signal.aborted) await failed(e)
      return false
    } finally {
      settled()
    }
  }

  async function signInWithPassword(email: string, password: string) {
    if (!cloud) return
    await withPassword(
      async (signal) => {
        await cloud.signInWithPassword(email, password, signal)
        await workspace.refresh()
        await loadDevices()
      },
      (e) => {
        const why = failure(e)
        error.value = why === 'failed' ? 'password' : why
      },
    )
  }

  /**
   * Creates an account with a password. The writer is signed in at once; the address is
   * confirmed afterwards, with the code Shiro emails, on a card that waits in a corner
   * (`confirmEmail`). An address that already has an account is said in the form (`exists`).
   */
  async function signUp(
    email: string,
    password: string,
    opts: { newsletter: boolean; locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' },
  ) {
    if (!cloud) return
    const made = await withPassword(
      (signal) => cloud.signUp(email, password, opts, signal),
      (e) => {
        // Shiro Cloud of the release before has no such route: there the account is created by
        // the email sign-in, which sets the password once the address is proven.
        if (e instanceof CloudError && (e.status === 404 || e.code === 'signed_out'))
          return signIn('email', { email, password, ...opts })
        error.value = failure(e)
      },
    )
    if (!made) return
    confirmLater.value = false
    await workspace.refresh()
    await loadDevices()
  }

  // --------------------------------------------------------------------- confirming the address
  /** The account was created with a password and its address is not confirmed yet. */
  const unconfirmed = computed(() => !!account.value?.unconfirmed)
  /**
   * Two weeks without confirming: the dialog that takes the code opens by itself each time
   * Shiro opens, and stays until the address is confirmed. `confirmSkipped`: the writer chose to
   * get to their books first, to export them; it asks again the next time Shiro opens.
   */
  const mustConfirm = computed(() => unconfirmed.value && !!account.value?.mustConfirm)
  const confirmSkipped = ref(false)
  /** Someone else proved that address: this account keeps what it holds and needs an address. */
  const addressTaken = computed(() => unconfirmed.value && !!account.value?.addressTaken)
  /**
   * The card that asks for the code was put off: Later keeps it away for a day, on this computer,
   * across restarts. It comes back by itself once the day is over, even with Shiro left open.
   */
  const confirmLaterUntil = ref(readConfirmLater())
  let confirmLaterTimer: ReturnType<typeof setTimeout> | undefined
  function armConfirmLater() {
    clearTimeout(confirmLaterTimer)
    const left = confirmLaterUntil.value - Date.now()
    if (left > 0) confirmLaterTimer = setTimeout(() => (confirmLaterUntil.value = 0), left)
    else confirmLaterUntil.value = 0
  }
  armConfirmLater()
  const confirmLater = computed({
    get: () => confirmLaterUntil.value > 0,
    set(later: boolean) {
      confirmLaterUntil.value = later ? Date.now() + CONFIRM_LATER_MS : 0
      try {
        if (later)
          globalThis.localStorage?.setItem(CONFIRM_LATER_KEY, String(confirmLaterUntil.value))
        else globalThis.localStorage?.removeItem(CONFIRM_LATER_KEY)
      } catch {
        // Storage can be unavailable; Later then lasts until Shiro is next opened.
      }
      armConfirmLater()
    },
  })
  /** What went wrong with the code or its email, in the words the card has for it. */
  const confirmError = ref<
    null | 'code' | 'expired' | 'tooMany' | 'offline' | 'failed' | 'exists' | 'email'
  >(null)
  function confirmFailure(e: unknown) {
    if (!cloud?.state.online) return 'offline'
    if (e instanceof CloudError && e.status === 429) return 'tooMany'
    if (e instanceof CloudError && e.code === 'exists') return 'exists'
    if (e instanceof CloudError && e.code === 'email') return 'email'
    return 'failed'
  }
  /**
   * The dialog that takes the code (ConfirmEmailDialog): opened from Profile, or by Shiro Cloud
   * refusing something that waits for the address to be confirmed (`confirmNeeded` then says
   * so in the dialog).
   */
  const confirmOpen = ref(false)
  const confirmNeeded = ref(false)
  watch(
    () => cloud?.state.unconfirmedStops ?? 0,
    (n, before) => {
      if (n <= before) return
      // The account this device remembers may not say so yet (confirmed state is the server's).
      if (!unconfirmed.value) return void cloud?.refreshAccount().catch(() => undefined)
      confirmNeeded.value = true
      confirmOpen.value = true
    },
  )
  watch(confirmOpen, (open) => {
    if (!open) confirmNeeded.value = false
  })
  watch(
    () => mustConfirm.value && !confirmSkipped.value,
    (must) => {
      if (must) confirmOpen.value = true
    },
    { immediate: true },
  )
  /**
   * A mistyped address, changed before it is confirmed: the code goes to the new one. True
   * when it went; `exists` when that address has an account.
   */
  async function changeEmail(email: string): Promise<boolean> {
    if (!cloud) return false
    confirmError.value = null
    try {
      await cloud.changeEmail(email)
      return true
    } catch (e) {
      confirmError.value = confirmFailure(e)
      return false
    }
  }
  /**
   * The code from the confirmation email, typed here. True once the address is confirmed; a
   * wrong code may be typed again, one that is over asks for a new email.
   */
  async function confirmEmail(code: string): Promise<boolean> {
    if (!cloud) return false
    confirmError.value = null
    try {
      const r = await cloud.confirmEmail(code)
      if (r && 'left' in r) confirmError.value = 'code'
      else if (!r) confirmError.value = 'expired'
      else return true
    } catch (e) {
      confirmError.value = confirmFailure(e)
    }
    return false
  }
  /** Sends the confirmation email again, with a fresh code. True when it went. */
  async function sendEmailCode(): Promise<boolean> {
    if (!cloud) return false
    confirmError.value = null
    try {
      await cloud.api.sendEmailCode()
      // An account set aside from its address is now waiting for a code there: it says so.
      if (addressTaken.value) await cloud.refreshAccount().catch(() => undefined)
      return true
    } catch (e) {
      confirmError.value = confirmFailure(e)
      return false
    }
  }
  /**
   * The account as Shiro Cloud has it now: the address may have been confirmed on another
   * device since this one last asked.
   */
  async function recheckConfirmation() {
    if (!unconfirmed.value || !cloud?.reachable) return
    await cloud.refreshAccount().catch(() => undefined)
  }

  /**
   * Sets or changes the password, signed in; `current` once there is one. True when it took.
   * `proof` when Shiro Cloud wants a fresh proof before it sets a first one: the screen asks for
   * it, then calls `setFirstPassword`. An older server sets it as it is.
   */
  async function setPassword(password: string, current?: string): Promise<boolean | 'proof'> {
    if (!cloud) return false
    error.value = null
    try {
      await cloud.setPassword(password, current)
      return true
    } catch (e) {
      if (!current && e instanceof CloudError && e.status === 403 && e.code === 'proof')
        return 'proof'
      const why = failure(e)
      error.value =
        why === 'failed' && e instanceof CloudError && e.status === 401 ? 'current' : why
      return false
    }
  }

  /**
   * Sets a first password with the proof given: one of the account's passkeys (`{ passkey: true }`
   * opens its sheet here), the authenticator's code, or the emailed code. Throws what Shiro Cloud
   * refused, for the proof's screen to say.
   */
  async function setFirstPassword(password: string, proof: PasskeyProofGiven | { passkey: true }) {
    await cloud!.setPassword(password, undefined, proof)
  }
  /** Emails a code that proves it is the writer, to set a first password without two-step. */
  function sendPasswordCode() {
    return cloud!.api.sendPasswordCode()
  }
  /**
   * What setting a first password accepts as a proof, strongest first, from what the app already
   * knows: a passkey when the account holds one and this app can run it, the authenticator's code
   * (or a recovery code) when two-step sign-in is on, and the emailed code when it is off.
   */
  const passwordProofs = computed<PasskeyProof[]>(() => {
    const a = cloud?.state.account
    if (!a) return []
    return [
      ...((a.passkeys ?? 0) > 0 && passkeysShow.value ? (['passkey'] as const) : []),
      ...(a.twoStep ? (['code'] as const) : (['email'] as const)),
    ]
  })
  /** The account changed under the proof's screen (on another device): asked again. */
  async function passwordProofsChanged() {
    await cloud?.refreshAccount().catch(() => undefined)
    await loadTwoStep()
  }

  function cancel() {
    abort?.abort()
    if (handoff.value) {
      handoffTurn++
      handoff.value = null
      handoffOwner = null
      cloud?.cancelHandoff()
    }
    cloud?.forgetSignIn()
    pending.value = null
    // The password chosen for a sign-in given up is not kept either.
    if (lastAsk) lastAsk.password = undefined
  }

  // ---------------------------------------------------------------------------- two-step sign-in
  /** Two-step sign-in for this account, as Settings › Profile shows it. */
  const twoStep = shallowRef<TwoStepStatus | null>(null)
  /**
   * An authenticator app is set up: its code is a second step. False for an account with two-step
   * sign-in by passkeys alone, whose code proofs are recovery codes. Read from the status once
   * known, else from the account (an older server, or before the status is asked).
   */
  const twoStepApp = computed(() =>
    twoStep.value ? twoStepAuthenticator(twoStep.value) : !!cloud?.state.account?.twoStep,
  )
  async function loadTwoStep() {
    if (!cloud?.reachable) return
    twoStep.value = await cloud.twoStep().catch(() => twoStep.value)
  }
  /**
   * This session proved it is the writer a moment ago (signed in, or gave a passkey or a code):
   * Shiro Cloud then takes changes here with no proof (`{ proven: true }`) until the time it
   * said, in the two-step status or the passkey list. A few seconds are kept in hand, so a
   * request does not reach it just past the end.
   */
  function proven(): boolean {
    const until = [twoStep.value?.provenUntil, passkeyList.value?.provenUntil]
      .map((at) => (at ? Date.parse(at) : 0))
      .reduce((a, b) => Math.max(a, b), 0)
    return until - 5000 > Date.now()
  }
  /** Shiro Cloud asked for a proof after all: the window is over, here too. */
  function provenOver() {
    if (twoStep.value?.provenUntil) twoStep.value = { ...twoStep.value, provenUntil: undefined }
    if (passkeyList.value?.provenUntil)
      passkeyList.value = { ...passkeyList.value, provenUntil: undefined }
  }
  /**
   * Email to Inbox: the writer's private address, null when they have none, undefined while it is
   * not known or where Shiro Cloud takes no mail (an older server, a server of one's own).
   */
  const inboxAddress = ref<string | null | undefined>(undefined)
  async function loadInboxAddress() {
    if (!cloud?.reachable || !cloud.state.account) return
    inboxAddress.value = await cloud.api
      .inboxAddress()
      .then((a) => a.address)
      .catch(() => undefined)
  }
  /** Makes the address, or a new one in its place: the old one stops receiving at once. */
  async function makeInboxAddress() {
    inboxAddress.value = (await cloud!.api.makeInboxAddress()).address
  }
  async function removeInboxAddress() {
    await cloud!.api.removeInboxAddress()
    inboxAddress.value = null
  }
  /** After a change: the status again, and the account, which says whether it is on. */
  async function twoStepChanged() {
    await loadTwoStep()
    await cloud?.refreshAccount().catch(() => undefined)
  }
  /**
   * Starts setting up the authenticator app: its secret. An account on with passkeys alone gives
   * its second step first (a recovery code, or `{ passkey: true }`).
   */
  function setUpTwoStep(step?: string | { passkey: true } | { proven: true }) {
    return cloud!.setUpTwoStep(step)
  }
  /**
   * A code from the app turns it on, or one of the account's passkeys alone (`{ passkey: true }`)
   * where Shiro Cloud allows it; the recovery codes come back, to show once.
   */
  async function turnOnTwoStep(step: string | { passkey: true } | { proven: true }) {
    const codes = await cloud!.turnOnTwoStep(step)
    await twoStepChanged()
    return codes
  }
  /** Removes the authenticator app, two-step sign-in kept on with the account's passkeys. */
  async function removeAuthenticator(step: string | { passkey: true } | { proven: true }) {
    await cloud!.removeAuthenticator(step)
    await twoStepChanged()
  }
  /** With a code, or with one of the account's passkeys (`{ passkey: true }`). */
  async function turnOffTwoStep(step: string | { passkey: true } | { proven: true }) {
    await cloud!.turnOffTwoStep(step)
    await twoStepChanged()
  }
  async function renewRecoveryCodes(step: string | { passkey: true } | { proven: true }) {
    const codes = await cloud!.renewRecoveryCodes(step)
    await twoStepChanged()
    return codes
  }
  /** Support was asked to turn it off: this app, signed in, keeps it on. */
  async function keepTwoStep() {
    twoStep.value = await cloud!.api.keepTwoStep()
    await cloud?.refreshAccount().catch(() => undefined)
  }

  async function signOut(force = false) {
    if (!cloud) return
    const r = await cloud.signOut(force)
    error.value = r === 'waiting' ? 'waiting' : null
    if (r === 'done') {
      devices.value = []
      invites.value = []
      deletedProjects.value = []
      passkeyList.value = null
      await workspace.refresh()
    }
  }

  async function loadDevices() {
    if (!cloud?.signedIn || cloud.state.offlineMode) return
    devices.value = await cloud.devices().catch(() => [])
  }

  /** When the account the writer deleted here will be erased, to say so once signed out. */
  const deleting = ref<string | null>(null)
  async function deleteAccount(confirm: string, shared: SharedProjectChoices = {}) {
    if (!cloud) return
    deleting.value = await cloud.deleteAccount(confirm, shared)
    error.value = null
    passkeyList.value = null
    devices.value = []
    invites.value = []
    deletedProjects.value = []
    await workspace.refresh()
  }

  /** The projects the writer owns and shares: each is handed to a co-author or erased. */
  async function deletionShared(): Promise<SharedOwnedProject[]> {
    if (!cloud?.signedIn) return []
    return cloud.api.deletionShared()
  }

  async function signOutDevice(id: string) {
    await cloud?.signOutDevice(id)
    await loadDevices()
  }

  async function update(patch: {
    name?: string
    newsletter?: boolean
    improve?: boolean
    improveTerms?: number
    creditsMail?: boolean
  }) {
    await cloud?.updateAccount(patch)
  }

  /**
   * Uploads the open local project; Shiro then opens the cloud copy and forgets the folder.
   * With `e2e`, the cloud copy is end-to-end encrypted: the device is unlocked first, and null
   * comes back when the writer backs out of that.
   */
  async function moveToCloud(e2e = false): Promise<string | null> {
    const v = workspace.vault
    const id = workspace.currentId
    if (!cloud || !v || !id) return null
    if (e2e && !(await useEncryptionStore().ready())) return null
    // What the writer just typed is in the files before they are copied.
    if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
    const p = v.project
    const next = await cloud.moveToCloud(v.fs, {
      title: p.title,
      type: typeOf(p),
      language: p.language,
      ...(e2e ? { e2e: true } : {}),
    })
    await backend.forget?.(id)
    await workspace.refresh()
    return next
  }

  /**
   * Moves several local projects to Shiro Cloud (Home's selection), one after the other, each as
   * Move to cloud does: the folder is forgotten once its copy is up and stays on disk as a
   * backup. `step` hears how many are done. Returns the ids that could not be moved; nothing of
   * theirs was forgotten.
   */
  async function moveManyToCloud(ids: string[], step?: (done: number) => void) {
    if (!cloud) return ids
    // The open project's latest text is in its files before they are copied.
    if (workspace.currentId && ids.includes(workspace.currentId) && !(await saveEverything()))
      return ids
    const failed: string[] = []
    let done = 0
    for (const id of ids) {
      const p = workspace.projects.find((x) => x.id === id)
      try {
        if (!p || p.storage !== 'local') throw new Error('Not a local project')
        const from = await backend.fs(id)
        await cloud.moveToCloud(from, { title: p.title, type: p.type, language: p.language })
        if (workspace.currentId === id) workspace.close()
        await backend.forget?.(id)
      } catch {
        failed.push(id)
      }
      step?.(++done)
    }
    await workspace.refresh()
    return failed
  }

  /**
   * Moves a whole series on this computer to Shiro Cloud as one unit (docs/series/cloud.md 3):
   * each book as Move to cloud moves it, then the series' own document with its World, the books
   * at their places. The folders stay on disk as a backup and are forgotten once all is up; if a
   * step fails, nothing is forgotten and what went up is taken back. Returns the series' books on
   * Shiro Cloud, in order.
   */
  async function moveSeriesToCloud(member: string, step?: (done: number) => void) {
    if (!cloud) throw new Error('Not signed in')
    const group = (await backend.groups?.(member))?.find((g) => g.file.level === 'series')
    if (!group) throw new Error('Not in a series')
    const books = group.members.filter((m) => m.kind === 'book' && m.id)
    if (workspace.currentId && books.some((b) => b.id === workspace.currentId)) {
      if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
      workspace.close()
    }
    const made: string[] = []
    let sid: string | null = null
    try {
      const ids: Record<string, string> = {}
      let done = 0
      for (const b of books) {
        const p = workspace.projects.find((x) => x.id === b.id)
        const from = await backend.fs(b.id!)
        const id = await cloud.moveToCloud(from, {
          title: p?.title ?? b.title,
          type: p?.type ?? 'novel',
          language: p?.language ?? 'en',
        })
        made.push(id)
        ids[b.folder] = id
        step?.(++done)
      }
      const first = workspace.projects.find((x) => x.id === books[0]?.id)
      sid = await cloud.createSeries({
        title: group.file.name,
        type: first?.type ?? 'novel',
        language: first?.language ?? 'en',
      })
      await seriesToDocument(group.fs, await cloud.fs(sid), ids)
      await cloud.flush(sid)
      for (const [i, id] of made.entries()) await cloud.setSeries(id, { id: sid, index: i + 1 })
    } catch (e) {
      for (const id of made) await cloud.remove(id).catch(() => {})
      if (sid) await cloud.remove(sid).catch(() => {})
      await workspace.refresh()
      throw e
    }
    for (const b of books) await backend.forget?.(b.id!)
    await workspace.refresh()
    return made
  }

  /**
   * Brings a whole cloud series to this computer as a series folder (docs/series/cloud.md 3): the
   * first book starts the series, the others join it in order, and the series' document fills
   * the folder with every path unchanged. The cloud copies go only once all came down. Returns
   * the first book's id on this computer.
   */
  async function moveSeriesToDevice(member: string, step?: (done: number) => void) {
    const s = cloud?.seriesOf(member)
    if (!cloud || !s) throw new Error('Not in a cloud series')
    const local = (
      o: {
        title: string
        type: CloudProjectType
        language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      },
      id: string,
    ) =>
      backend.create({
        ...o,
        storage: 'local',
        fill: async (fs) => {
          const r = await cloud.download(id, fs)
          if (r.missing.length) throw new Error(`${r.missing.length} files could not be downloaded`)
        },
      })
    const books = cloud.seriesBooks(s.id)
    if (workspace.currentId && books.some((b) => b.id === workspace.currentId)) {
      if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
      workspace.close()
    }
    const doc = await cloud.fs(s.id)
    const kept = parseSeriesFile(await doc.read(SERIES_FILE).catch(() => ''))
    const made: string[] = []
    let first: string | null = null
    let done = 0
    for (const b of books) {
      const id = await local({ title: b.title, type: b.type, language: b.language }, b.id)
      if (!id) throw new Error('The book could not be made on this computer')
      made.push(id)
      if (!first) {
        first = await backend.startSeries!(id, s.title)
        const group = (await backend.groups!(first)).find((g) => g.file.level === 'series')!
        await documentToSeries(doc, group.fs)
        // The folder's own books, as it lays them out, under the series' settings from Cloud.
        if (kept) await writeSeriesFile(group.fs, { ...kept, items: group.file.items })
      } else {
        const group = (await backend.groups!(first)).find((g) => g.file.level === 'series')!
        await backend.joinSeries!(group, id, b.title)
      }
      step?.(++done)
    }
    if (first && kept) {
      // Every book in, at its place: the series' file as Cloud kept it, items as the folder has them.
      const group = (await backend.groups!(first)).find((g) => g.file.level === 'series')!
      const items = (parseSeriesFile(await group.fs.read(SERIES_FILE)) ?? group.file).items
      await writeSeriesFile(group.fs, {
        ...kept,
        items: items.map(({ project: _, ...i }) => i),
      })
    }
    for (const b of books) await cloud.remove(b.id)
    await cloud.remove(s.id)
    await workspace.refresh()
    return first
  }

  /**
   * A cloud book leaves its series (docs/series/cloud.md 3): it takes a copy of the series' World
   * and custom kinds, and is standalone again; the series keeps everything.
   */
  async function leaveCloudSeries(id: string) {
    const s = cloud?.seriesOf(id)
    if (!cloud || !s) throw new Error('Not in a cloud series')
    if (workspace.currentId === id) {
      if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
      workspace.close()
    }
    const doc = await cloud.fs(s.id)
    const book = await cloud.fs(id)
    for (const root of SERIES_ROOTS) await copyTree(doc, book, root)
    const file = parseSeriesFile(await doc.read(SERIES_FILE).catch(() => ''))
    if (file)
      await writeSeriesFile(doc, { ...file, items: file.items.filter((i) => i.project !== id) })
    await cloud.setSeries(id, null)
    await workspace.refresh()
  }

  /**
   * Turns the open cloud project into a folder on this computer and removes the cloud copy (a
   * project is never both). Where there are no folders (web), it saves a zip and keeps the cloud.
   */
  async function downloadVault(): Promise<string | null> {
    const v = workspace.vault
    const id = workspace.currentId
    if (!cloud || !v || !id) return null
    // What the writer just typed is in the project before it is copied and the cloud copy goes.
    if (!(await saveEverything())) throw new Error('The latest text could not be saved.')
    if (cloud.unconfirmed) throw new Error('Changes are still waiting to upload.')
    const p = v.project
    const local = await backend.create({
      title: p.title,
      type: typeOf(p),
      language: p.language,
      storage: 'local',
      chooseLocation: true,
      fill: async (fs) => {
        const r = await cloud.download(id, fs)
        // The cloud copy goes next: only once every file came down.
        if (r.missing.length)
          throw new Error(
            `${r.missing.length} files could not be downloaded, so the cloud project is kept: ${r.missing.slice(0, 3).join(', ')}`,
          )
        return r
      },
    })
    if (!local) return null
    await cloud.remove(id)
    await workspace.refresh()
    return local
  }

  async function loadDeleted() {
    if (!cloud?.signedIn || cloud.state.offlineMode) return
    const list = await cloud.api.deletedProjects().catch(() => deletedProjects.value)
    deletedProjects.value = Array.isArray(list) ? list : []
  }

  /** Brings a project back from Recently deleted, into the list of everyone it was shared with. */
  async function restoreProject(id: string) {
    if (!cloud) return
    await cloud.api.restoreProject(id)
    deletedProjects.value = deletedProjects.value.filter((p) => p.id !== id)
    await workspace.refresh()
  }

  /** Erases a project of Recently deleted now, without waiting for its day. */
  async function eraseProject(id: string) {
    if (!cloud) return
    await cloud.api.eraseProject(id)
    deletedProjects.value = deletedProjects.value.filter((p) => p.id !== id)
  }

  async function loadInvites() {
    if (!cloud?.signedIn || cloud.state.offlineMode) return
    invites.value = await cloud.api.invites().catch(() => invites.value)
  }

  /** Accepts or declines an invite; an accepted project joins the list. */
  async function answerInvite(id: string, accept: boolean): Promise<string | null> {
    if (!cloud) return null
    const p = accept ? await cloud.api.acceptInvite(id) : null
    if (!accept) await cloud.api.declineInvite(id)
    invites.value = invites.value.filter((i) => i.id !== id)
    if (p) await workspace.refresh()
    return p?.id ?? null
  }

  /** A co-author leaves the open shared project. */
  async function leaveProject() {
    const id = workspace.currentId
    if (!cloud || !id) return
    await cloud.leave(id)
    await workspace.refresh()
  }

  function setOfflineMode(on: boolean) {
    cloud?.setOfflineMode(on)
  }

  return {
    available: !!cloud,
    account,
    sync,
    syncOf,
    offlineMode,
    initials,
    pending,
    waiting,
    error,
    devices,
    invites,
    loadInvites,
    deletedProjects,
    loadDeleted,
    restoreProject,
    eraseProject,
    answerInvite,
    leaveProject,
    restore,
    signIn,
    resume,
    enterCode,
    resend,
    secondStep,
    enterSecondStep,
    passkeysShow,
    checkPasskeys,
    secondPasskey,
    linkPasskey,
    secondAuthenticator,
    keepSecondPasskeyReady,
    signInWithPasskey,
    passkeyAutofill,
    startAutofill,
    stopAutofill,
    enterSecondStepWithPasskey,
    handoffShow,
    secondHandoff,
    handoff,
    signInByHandoff,
    enterSecondStepByHandoff,
    stopHandoff,
    passkeyList,
    loadPasskeys,
    passkeysChanged,
    addPasskey,
    sendPasskeyCode,
    renamePasskey,
    removePasskey,
    inboxAddress,
    loadInboxAddress,
    makeInboxAddress,
    removeInboxAddress,
    twoStep,
    loadTwoStep,
    proven,
    provenOver,
    setUpTwoStep,
    turnOnTwoStep,
    removeAuthenticator,
    twoStepApp,
    turnOffTwoStep,
    renewRecoveryCodes,
    keepTwoStep,
    claim,
    linkOwner,
    enterWithLink,
    signInWithPassword,
    passwordSent,
    signUp,
    unconfirmed,
    confirmLater,
    confirmError,
    addressTaken,
    mustConfirm,
    confirmSkipped,
    confirmEmail,
    confirmOpen,
    confirmNeeded,
    changeEmail,
    sendEmailCode,
    recheckConfirmation,
    setPassword,
    setFirstPassword,
    sendPasswordCode,
    passwordProofs,
    passwordProofsChanged,
    cancel,
    signOut,
    loadDevices,
    signOutDevice,
    deleteAccount,
    deletionShared,
    deleting,
    update,
    offlineModeAvailable,
    setOfflineMode,
    moveToCloud,
    moveManyToCloud,
    downloadVault,
    moveSeriesToCloud,
    moveSeriesToDevice,
    leaveCloudSeries,
  }
})
