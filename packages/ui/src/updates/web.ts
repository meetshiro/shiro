import type { Updates, UpdateState } from '../backend/types'

/** While the tab is visible, how often it asks whether a newer build is out. */
export const CHECK_EVERY_MS = 15 * 60_000
/** Coming back to the tab asks at once, unless it asked this recently. */
export const CHECK_ON_RETURN_MS = 5 * 60_000

export interface WebUpdatesOptions {
  /** This build's version (`20261110.0912`: its UTC build time, which sorts). */
  version: string
  /** Where the newest build's version is published; `/version.json` beside the app. */
  url?: string
  fetch?: typeof fetch
  now?: () => number
  /** Reloads onto the new build; tests pass a stand-in. */
  reload?: () => void
  /** The page, for visibility and for chunks that fail to load; tests pass stand-ins. */
  document?: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>
  window?: Pick<Window, 'addEventListener' | 'removeEventListener'>
}

/**
 * How an open tab learns that a newer build of the web app is out (deploy/web.sh publishes
 * `version.json` last, once the build's page is in place). It asks when the tab comes back into
 * view (at most every 5 minutes), every 15 minutes while it is in view, and at once when a part
 * of the app fails to load: after a month the old build's files are cleared, and a tab that old
 * can only go forward. A version different from its own means a new one is out; nothing changes
 * until the writer clicks Refresh (the update card).
 *
 * An answer that is not the expected JSON is no news: a network error, or the app's own page
 * where the file is not published yet.
 */
export function webUpdates(o: WebUpdatesOptions): Updates & { stop(): void } {
  const url = o.url ?? '/version.json'
  const doFetch = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
  const now = o.now ?? (() => Date.now())
  const doc = o.document ?? (typeof document === 'undefined' ? undefined : document)
  const win = o.window ?? (typeof window === 'undefined' ? undefined : window)
  const watchers = new Set<(s: UpdateState) => void>()
  let state: UpdateState = { status: 'none' }
  let broken = false
  let asked = 0
  let timer: ReturnType<typeof setInterval> | undefined
  let started = false

  const set = (next: UpdateState) => {
    if (JSON.stringify(next) === JSON.stringify(state)) return
    state = next
    for (const cb of watchers) cb(state)
  }

  async function check(): Promise<UpdateState> {
    asked = now()
    let newest: string | null = null
    try {
      const res = await doFetch(url, { cache: 'no-store' })
      const body = res.ok ? ((await res.json()) as { version?: unknown }) : null
      if (typeof body?.version === 'string' && body.version) newest = body.version
    } catch {
      // No network, or not JSON: no news.
    }
    if (newest && newest !== o.version)
      set({ status: 'ready', version: newest, ...(broken ? { broken } : {}) })
    // A part failed to load and the newest version could not be read: only a reload can help.
    else if (broken) set({ status: 'ready', version: o.version, broken })
    return state
  }

  const visible = () => !doc || doc.visibilityState === 'visible'
  const onVisible = () => {
    if (visible() && now() - asked >= CHECK_ON_RETURN_MS) void check()
  }
  const onPreloadError = (e: Event) => {
    // Vite throws from the failed import unless this is cancelled; the card takes it from here.
    e.preventDefault()
    broken = true
    void check()
  }
  function start() {
    if (started) return
    started = true
    doc?.addEventListener('visibilitychange', onVisible)
    win?.addEventListener('vite:preloadError', onPreloadError)
    timer = setInterval(() => {
      if (visible()) void check()
    }, CHECK_EVERY_MS)
    void check()
  }

  return {
    kind: 'refresh',
    version: o.version,
    watch(cb) {
      watchers.add(cb)
      cb(state)
      start()
      return () => watchers.delete(cb)
    },
    check,
    apply: async () => (o.reload ?? (() => location.reload()))(),
    stop() {
      if (timer) clearInterval(timer)
      doc?.removeEventListener('visibilitychange', onVisible)
      win?.removeEventListener('vite:preloadError', onPreloadError)
      started = false
    },
  }
}
