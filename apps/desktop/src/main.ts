import {
  browserPasskeys,
  closeBlocked,
  Cloud,
  createShiroApp,
  keptAddress,
  loopbackHandoff,
  MemoryBackend,
  saveEverything,
  setClientTag,
  startCrashReports,
  type AppStorePurchases,
  type Backend,
  type Desk,
  type NativeCrash,
  type NativeDictation,
  type SharedCapture,
  type Updates,
  windowFullscreen,
  withCloud,
} from '@shiro/ui'
import { captureLink, type CaptureAsk } from '@shiro/core'
import '@shiro/ui/styles.css'
import { TauriBackend } from './backend'
import { shellUpdates } from './updates'

// Inside the desktop shell projects are folders on disk; in a plain browser (the e2e tests and
// `pnpm dev`) the sample project lives in memory.
const inTauri = '__TAURI_INTERNALS__' in window
// A test may ask the preview for a writer with no project yet.
const noProjects = (window as unknown as { __shiroNoProjects?: boolean }).__shiroNoProjects
const backend = inTauri
  ? new TauriBackend()
  : noProjects
    ? new MemoryBackend({ projects: {} })
    : new MemoryBackend()
// A test may ask the preview to open offline as the Mac and iPhone apps do (Settings › Offline).
if (!inTauri && (window as unknown as { __shiroOpensOffline?: boolean }).__shiroOpensOffline)
  Object.assign(backend, { opensOffline: true })
// The app's version and system, from the shell. It names itself to Shiro Cloud with them, which
// holds each platform to a minimum version and tells an older app to update. A build from
// source is 0.0.0: it says so, and no minimum is likely to stop it by mistake.
const PLATFORMS: Record<string, string> = { macos: 'mac', windows: 'windows', linux: 'linux' }
/** The kinds of copy that replace themselves (src-tauri/src/update.rs, `updatable`). */
const UPDATABLE = new Set(['app', 'nsis', 'appimage', 'deb', 'rpm'])
const info = inTauri
  ? await import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke<{ version: string; os: string; bundle?: string }>('app_info'))
      .catch(() => null)
  : null
if (info && PLATFORMS[info.os] && info.version !== '0.0.0')
  setClientTag(PLATFORMS[info.os]!, info.version)
// The desktop app updates itself (the shell downloads, the update card offers the restart), as
// the Mac app, the Windows installer's copy, and on Linux the AppImage and the .deb and .rpm
// packages; those two install only on Restart, since the system asks for the password.
if (info && UPDATABLE.has(info.bundle ?? '') && backend instanceof TauriBackend)
  backend.updates = shellUpdates(info.version, !['deb', 'rpm'].includes(info.bundle ?? ''))
// The writing desk's small windows (docs/desk), the capture window and the sprint pill: they hold
// no book, so they have nothing to save on close and no place to come back to.
const deskWindow = /^#\/(capture|pill)\b/.test(location.hash)
// Just restarted into an update: open where the writer was (the update card puts the caret back).
if (inTauri && !deskWindow) {
  const back = keptAddress(localStorage)
  if (back && !location.hash) location.hash = back
}
// The desktop shell runs no passkeys: its webview's origin can never use Shiro's RP ID, so it
// passes none. It hands them to the system browser instead, on the web app's own page, which
// sends the answer back to the loopback address the shell already listens on for a connector's
// sign-in. In the browser preview a test may ask for the browser's own, as the web app has them,
// to drive Chromium's virtual authenticator.
const previewPasskeys =
  !inTauri && !!(window as unknown as { __shiroPasskeys?: boolean }).__shiroPasskeys
// Cloud projects sit beside local ones once the writer signs in; until then nothing reaches
// Shiro's servers.
const cloud = new Cloud({
  device: inTauri ? 'Shiro for desktop' : 'Shiro in the browser',
  secrets: backend.secrets,
  api: import.meta.env.VITE_SHIRO_API,
  sync: import.meta.env.VITE_SHIRO_SYNC,
  ...(previewPasskeys ? { passkeys: browserPasskeys() } : {}),
  ...(backend instanceof TauriBackend ? { passkeyHandoff: loopbackHandoff(backend.oauth) } : {}),
})
// In the browser preview, a test may stand in for the shell's recogniser to write out voice memos.
const transcriber = (window as unknown as { __shiroTranscribe?: NativeDictation['transcribe'] })
  .__shiroTranscribe
if (backend instanceof MemoryBackend && transcriber)
  (backend as { dictation?: NativeDictation }).dictation = {
    kind: 'whisper',
    ready: async () => 'ready',
    start: async () => {
      throw new Error('unavailable')
    },
    transcribe: transcriber,
  }
// ...and for the phone's share sheet, with what another app shared.
const shared = (window as unknown as { __shiroShared?: SharedCapture[] }).__shiroShared
if (backend instanceof MemoryBackend && shared)
  (backend as { shared?: { take(): Promise<SharedCapture[]> } }).shared = {
    take: async () => shared.splice(0),
  }
// ...and for the phone's capture links (its home-screen widgets): `__shiroLink(url)` follows one.
if (backend instanceof MemoryBackend && (window as { __shiroLinks?: boolean }).__shiroLinks) {
  const heard = new Set<(ask: CaptureAsk) => void>()
  ;(backend as { captureLinks?: Backend['captureLinks'] }).captureLinks = {
    listen(cb) {
      heard.add(cb)
      return () => heard.delete(cb)
    },
  }
  ;(window as unknown as { __shiroLink: (url: string) => void }).__shiroLink = (url) => {
    const ask = captureLink(url)
    if (ask) heard.forEach((cb) => cb(ask))
  }
}
// ...and for the desktop shell's writing desk (the shortcut, the tray, the pill), with what it
// would say and a record of what it is told.
const previewDesk = (window as unknown as { __shiroDesk?: Desk }).__shiroDesk
if (backend instanceof MemoryBackend && previewDesk) (backend as { desk?: Desk }).desk = previewDesk
// ...and for a newer version of the app being ready, to show the update card.
const previewUpdates = (window as unknown as { __shiroUpdates?: Updates }).__shiroUpdates
if (backend instanceof MemoryBackend && previewUpdates)
  (backend as { updates?: Updates }).updates = previewUpdates
// ...and for the web and phone apps, which keep books in the cloud only.
const wrapped = withCloud(backend, cloud)
if (backend instanceof MemoryBackend && (window as { __shiroCloudOnly?: boolean }).__shiroCloudOnly)
  wrapped.cloudOnly = true
// ...and for a phone app from a store, which sells nothing and asks before hosted AI runs.
if (backend instanceof MemoryBackend && (window as { __shiroStore?: boolean }).__shiroStore)
  wrapped.store = true
// ...and for the iPhone and iPad app, which sells the plans through Apple: what stands in for
// StoreKit, beside `__shiroStore`.
const previewAppStore = (window as { __shiroAppStore?: AppStorePurchases }).__shiroAppStore
if (backend instanceof MemoryBackend && previewAppStore) wrapped.appStore = previewAppStore
// ...and for the iPhone app, which is built without encrypted books.
if (
  backend instanceof MemoryBackend &&
  (window as { __shiroNoEncryptedBooks?: boolean }).__shiroNoEncryptedBooks
)
  wrapped.noEncryptedBooks = true
const { app, router } = createShiroApp({ backend: wrapped })
// Crash reports (packages/ui/src/crash/reports.ts): the desktop app asks before each one goes,
// unless the writer chose otherwise in Settings › Privacy, and offline mode sends none. A desk
// window cannot ask: it sends only when the writer chose to always send. The shell's panics since
// the last start are offered by the main window.
startCrashReports({
  app,
  router,
  kind: 'desktop',
  send: async (r) => !cloud.state.offlineMode && (await cloud.api.reportCrash(r)),
  canAsk: !deskWindow,
  ...(inTauri && !deskWindow
    ? {
        native: () =>
          import('@tauri-apps/api/core').then(({ invoke }) =>
            invoke<NativeCrash[]>('crash_reports_take'),
          ),
      }
    : {}),
})
// In the browser preview, tests stand in for an agent through the in-memory local server.
if (backend instanceof MemoryBackend) {
  ;(window as unknown as { __shiroLocalApi: unknown }).__shiroLocalApi = backend.localApi
  // ...and for another app changing a file of the project, as the desktop watcher reports it.
  ;(window as unknown as { __shiroOutside: unknown }).__shiroOutside = (
    id: string,
    path: string,
    text: string | ((old: string) => string),
  ) => backend.outside(id, path, text)
  // ...and read a project's files, to see what was written where.
  ;(window as unknown as { __shiroFs: unknown }).__shiroFs = (id: string) => backend.fs(id)
}
router.isReady().then(() => {
  app.mount('#app')
  if (info?.os === 'linux' && !deskWindow)
    void import('@tauri-apps/api/core')
      .then(({ invoke }) => invoke('renderer_ready'))
      .catch(() => {})
})

// Closing a window, or quitting (the app closes each window), first saves every open scene. If
// the text cannot be saved (a disk gone, full or read-only), the window stays open and says so;
// closing again closes anyway, the recovery copies still holding the text.
if (inTauri && !deskWindow)
  void (async () => {
    const [{ getCurrentWindow }, { invoke }] = await Promise.all([
      import('@tauri-apps/api/window'),
      import('@tauri-apps/api/core'),
    ])
    // Focus fills the screen with the window's own full screen, which the page cannot ask for.
    windowFullscreen.set = (on) => getCurrentWindow().setFullscreen(on)
    // The window's title follows the page's ("<Book> · Write - Shiro"), which the app keeps current.
    const follow = () =>
      void getCurrentWindow()
        .setTitle(document.title)
        .catch(() => {})
    follow()
    new MutationObserver(follow).observe(document.head, {
      subtree: true,
      childList: true,
      characterData: true,
    })
    await getCurrentWindow().onCloseRequested(async (event) => {
      if (closeBlocked.value) return
      if (await saveEverything()) return
      event.preventDefault()
      closeBlocked.value = true
      await invoke('quit_cancelled').catch(() => {})
    })
  })()
