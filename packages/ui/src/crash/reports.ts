import {
  CloudError,
  CRASH_LIMITS,
  type CrashApp,
  type CrashKind,
  type CrashReport,
} from '@shiro/core'
import { reactive } from 'vue'
import type { App } from 'vue'
import type { Router } from 'vue-router'

/**
 * Crash reports: what broke in the app, sent to Shiro Cloud (`POST /v1/errors`), which passes it
 * on to the error tracking it reports its own errors to (Better Stack). The web app and the phone
 * send them unless the writer turns them off; the desktop app asks first, since nothing leaves it
 * until the writer signs in (the privacy rules). The choice is this device's, in Settings ›
 * Privacy: ask each time, always send, never send.
 *
 * A report holds the error's message and stack and where in the app it happened (a route's
 * pattern, never a book's id), with the home folder taken out of paths, addresses out of the
 * text and the query and fragment out of every address in it. It never holds the writer's text,
 * their account, or the session: it goes without one even when they are signed in.
 */
export type CrashChoice = 'ask' | 'always' | 'never'
export const CRASH_CHOICES: readonly CrashChoice[] = ['ask', 'always', 'never']

/** Where the choice is kept on this device. */
export const CRASH_CHOICE_KEY = 'shiro.crashReports'
/** At most this many reports leave in one run of the app: a loop that throws is one fault. */
export const MAX_SENT = 5
/** At most this many wait for the writer's answer. */
const MAX_WAITING = 5

/** A panic of the desktop shell, kept on disk until the next start (src-tauri/src/crash.rs). */
export interface NativeCrash {
  message: string
  location?: string
  thread?: string
  version?: string
}

export const crashReports = reactive({
  /** Whether this app reports at all: set by `startCrashReports`. */
  on: false,
  app: 'web' as CrashApp,
  choice: 'always' as CrashChoice,
  /** Reports that wait for the writer's answer, while the choice is to ask. */
  waiting: [] as CrashReport[],
  /** The writer said "Don't send": nothing more is asked until the app starts again. */
  quiet: false,
})

let deliver: ((r: CrashReport) => Promise<boolean>) | null = null
let sent = 0
const seen = new Set<string>()

/** The default where nothing is chosen yet: the desktop app asks, the web app and phone send. */
export const defaultChoice = (app: CrashApp): CrashChoice => (app === 'desktop' ? 'ask' : 'always')

function load(app: CrashApp): CrashChoice {
  try {
    const v = localStorage.getItem(CRASH_CHOICE_KEY)
    if (v && (CRASH_CHOICES as readonly string[]).includes(v)) return v as CrashChoice
  } catch {
    // Storage refused: the default.
  }
  return defaultChoice(app)
}

/** Sets this device's choice. Always sends what waits; never drops it. */
export function setCrashChoice(choice: CrashChoice) {
  crashReports.choice = choice
  try {
    localStorage.setItem(CRASH_CHOICE_KEY, choice)
  } catch {
    // Kept for this run only.
  }
  if (choice === 'always') for (const r of crashReports.waiting.splice(0)) send(r)
  if (choice === 'never') crashReports.waiting.splice(0)
}

/**
 * The writer's answer on the crash card: send what waits or not, and with `remember`, the same
 * from now on without asking.
 */
export function answerCrash(yes: boolean, remember = false) {
  const waiting = crashReports.waiting.splice(0)
  if (remember) setCrashChoice(yes ? 'always' : 'never')
  if (yes) for (const r of waiting) send(r)
  else crashReports.quiet = true
}

function send(r: CrashReport) {
  if (!deliver || sent >= MAX_SENT) return
  sent++
  void deliver(r).catch(() => false)
}

// The home folder in a path: /Users/name, /home/name, C:\Users\name (and in a file: address).
const HOME =
  /(?:\/Users|\/home)\/[^/\s:'"()]+|[A-Za-z]:\\(?:Users|Documents and Settings)\\[^\\\s:'"()]+/g
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
// An address's query and fragment (a book's id in the hash, a token in a query), keeping the
// line and column a stack's frame ends with.
const URL_TAIL = /(\b[a-z][a-z\d+.-]*:\/\/[^\s?#'"()]*)[?#][^\s'"()]*?(:\d+:\d+)?(?=[\s'"()]|$)/gi

/** Takes what could name the writer out of a report's text. */
export function scrub(text: string): string {
  return text.replace(URL_TAIL, '$1$2').replace(HOME, '~').replace(EMAIL, '[email]')
}

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/**
 * Faults that are not Shiro's to fix, or are said elsewhere: the network gone, a request the
 * server refused (Shiro Cloud reports its own), a browser extension's script, a cancelled call,
 * a new build's files replacing the old ones (the update card says so), and the browser's
 * ResizeObserver warning.
 */
export function isNoise(e: unknown, message: string, stack = ''): boolean {
  if (e instanceof CloudError) return true
  const name = e instanceof Error ? e.name : ''
  if (name === 'AbortError') return true
  if (/(chrome|moz|safari(-web)?)-extension:\/\//.test(stack)) return true
  return (
    message === 'Script error.' ||
    /ResizeObserver loop/.test(message) ||
    /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource)\.?$/.test(
      message,
    ) ||
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
      message,
    )
  )
}

function messageOf(e: unknown): string {
  if (e instanceof Error) return e.message ? `${e.name}: ${e.message}` : e.name
  if (typeof e === 'string') return e
  // An object thrown or rejected with: its kind, never what it holds.
  return `Non-error ${e === null ? 'null' : typeof e} thrown`
}

/** Builds the report for a fault, or null for one that is noise. */
export function crashReport(
  app: CrashApp,
  kind: CrashKind,
  e: unknown,
  where?: string,
): CrashReport | null {
  const message = messageOf(e)
  const stack = e instanceof Error && e.stack ? e.stack : ''
  if (isNoise(e, message, stack)) return null
  return {
    app,
    kind,
    message: cut(scrub(message), CRASH_LIMITS.message),
    ...(stack ? { stack: cut(scrub(stack), CRASH_LIMITS.stack) } : {}),
    ...(where ? { where: cut(where, CRASH_LIMITS.where) } : {}),
  }
}

/** A panic kept by the shell, as a report. */
export function panicReport(c: NativeCrash, where = 'shell'): CrashReport {
  const at = [c.location ? `at ${c.location}` : '', c.thread ? `thread ${c.thread}` : '']
    .filter(Boolean)
    .join(', ')
  return {
    app: 'desktop',
    kind: 'panic',
    message: cut(scrub(`panic: ${c.message}`), CRASH_LIMITS.message),
    ...(at ? { stack: cut(scrub(at), CRASH_LIMITS.stack) } : {}),
    where: c.version ? `${where} ${c.version}` : where,
  }
}

/** Takes in one report: sent, kept for the writer's answer, or dropped, as the choice says. */
export function takeCrash(r: CrashReport | null, canAsk = true) {
  if (!r || !crashReports.on) return
  const key = `${r.kind}|${r.message}|${r.stack?.split('\n')[1] ?? ''}`
  if (seen.has(key)) return
  seen.add(key)
  if (crashReports.choice === 'never') return
  if (crashReports.choice === 'always') return send(r)
  if (!canAsk || crashReports.quiet || crashReports.waiting.length >= MAX_WAITING) return
  crashReports.waiting.push(r)
}

/** Where in the app: the route's pattern, with the lens or the settings page it names. */
function whereOf(router?: Router): string | undefined {
  const route = router?.currentRoute.value
  if (!route) return undefined
  const pattern = route.matched.at(-1)?.path ?? ''
  const named = ['lens', 'section']
    .map((p) => route.params[p])
    .filter((v): v is string => typeof v === 'string' && /^[a-z][a-z-]{0,30}$/.test(v))
  return [pattern, ...named].filter(Boolean).join(' ') || undefined
}

export interface CrashReportsOptions {
  app: App
  router?: Router
  /** Which app this is: it sets the default choice and is said in each report. */
  kind: CrashApp
  /** Sends one report; the Cloud API's `reportCrash`. */
  send: (r: CrashReport) => Promise<boolean>
  /** Whether this window can show the card that asks (a desk window cannot). */
  canAsk?: boolean
  /** The shell's panics since the last start, taken once (the desktop app). */
  native?: () => Promise<NativeCrash[]>
}

/**
 * Starts reporting: the window's uncaught errors and unanswered promises, and the errors of the
 * app's views, which Vue would otherwise only print. Call it once, before the app mounts.
 */
export function startCrashReports(o: CrashReportsOptions) {
  crashReports.on = true
  crashReports.app = o.kind
  crashReports.choice = load(o.kind)
  deliver = o.send
  const canAsk = o.canAsk ?? true
  const take = (kind: CrashKind, e: unknown) => {
    try {
      takeCrash(crashReport(o.kind, kind, e, whereOf(o.router)), canAsk)
    } catch {
      // The reporter never adds a fault of its own.
    }
  }
  const before = o.app.config.errorHandler
  o.app.config.errorHandler = (e, instance, info) => {
    take('view', e)
    if (before) before(e, instance, info)
    else console.error(e)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('error', (ev) => take('error', ev.error ?? ev.message))
    window.addEventListener('unhandledrejection', (ev) => take('rejection', ev.reason))
  }
  if (o.native)
    void o
      .native()
      .then((list) => {
        for (const c of list) takeCrash(panicReport(c), canAsk)
      })
      .catch(() => {})
}

/** For tests: the reporter as it is before it starts. */
export function resetCrashReports() {
  crashReports.on = false
  crashReports.app = 'web'
  crashReports.choice = 'always'
  crashReports.waiting.splice(0)
  crashReports.quiet = false
  deliver = null
  sent = 0
  seen.clear()
}
