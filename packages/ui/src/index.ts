import { createPinia } from 'pinia'
import { createApp } from 'vue'
import type { Router } from 'vue-router'
import App from './App.vue'
import { whenIdle } from './composables/whenIdle'
import { detectLocale, type Locale } from './i18n/locale'
import { createAppI18n, loadMessages } from './i18n/messages'
import { detectPlatform, PlatformKey, type Platform } from './platform'
import { addDeskRoutes, createShiroRouter } from './router'
import { BackendKey, type Backend } from './backend/types'
import { MemoryBackend } from './backend/memory'
import { handleOAuthCallback } from './stores/connectors'
import { guardStrayDrops } from './dropGuard'
import { dropKeylessKeys } from './keylessKeys'
import { trackFileDrags } from './drop/fileDrag'
import { trackItemDrags } from './drop/itemDrag'
import { markSitePages } from './storeApp'
import { savedLocale } from './stores/ui'
import { keepPhoneScale } from './composables/useKeyboardInset'

export interface ShiroAppOptions {
  platform?: Platform
  router?: Router
  locale?: Locale
  backend?: Backend
}

/** Builds the Shiro client. Desktop, web and phone mount the same app. */
export function createShiroApp(options: ShiroAppOptions = {}) {
  // A connector's sign-in popup coming back: hand the code over and close (plugins spec 8).
  handleOAuthCallback()
  // A file dropped beside every drop target must not open in place of the app.
  // ...and while one is dragged, the places that take it show themselves; the same for a scene,
  // a chapter or a passage dragged out of Write.
  if (typeof window !== 'undefined') {
    // A keydown with no key (autofill, an extension) must not reach a listener that reads it.
    dropKeylessKeys()
    guardStrayDrops()
    trackFileDrags()
    trackItemDrags()
    // Safari on an iPhone must not zoom in on a field and leave the app cut off.
    keepPhoneScale()
  }
  const app = createApp(App)
  const router = options.router ?? createShiroRouter()
  if (options.backend?.desk) addDeskRoutes(router)
  app.use(createPinia())
  // Only the language the app opens in loads before the first page: the one saved on this
  // device, else the system's. A book's own language loads when Shiro writes names into it.
  const locale = savedLocale() ?? options.locale ?? detectLocale()
  const strings = loadMessages(locale)
  app.use(createAppI18n(locale))
  router.beforeEach(() => strings.then(() => undefined))
  // English stands in for a string a language lacks: it follows once the first page is up.
  if (typeof window !== 'undefined' && locale !== 'en')
    void router.isReady().then(() => whenIdle(() => void loadMessages('en').catch(() => {}), 5000))
  app.use(router)
  app.provide(PlatformKey, options.platform ?? detectPlatform())
  const backend: Backend = options.backend ?? new MemoryBackend()
  // From a store app, every page of the website opens without the links that sell.
  if (backend.store) markSitePages(backend)
  app.provide(BackendKey, backend)
  return { app, router }
}

export { detectLocale, LOCALES, type Locale } from './i18n/locale'
export {
  bookLocale,
  createAppI18n,
  loadMessages,
  messages,
  wordsIn,
  wordsInEvery,
  type Messages,
  type Say,
} from './i18n/messages'
export { detectPlatform, formatKeys, PlatformKey, usePlatform, type Platform } from './platform'
export { createShiroRouter } from './router'
export { guardStrayDrops } from './dropGuard'
export { useUiStore, type ThemeChoice } from './stores/ui'
export { useWorkspaceStore } from './stores/workspace'
export {
  BackendKey,
  stampToIso,
  summarize,
  homeLine,
  useBackend,
  type Backend,
  type BackupCopy,
  type Backups,
  type BackupSet,
  type BackupState,
  type BackupStatus,
  type GroupInfo,
  type GroupMember,
  type LocalApi,
  type LocalApiAnswer,
  type LocalApiClient,
  type LocalApiRequest,
  type LocalApiState,
  type LocalModels,
  SecretLockedError,
  type SecretAccess,
  type Secrets,
  type SecretsStatus,
  type SecretStore,
  type SharedCapture,
  type WatchFrom,
  type WidgetToday,
} from './backend/types'
export { MemoryBackend, MemoryLocalApi, tabSecrets } from './backend/memory'
export {
  hasSecretGate,
  isSecretLocked,
  onSecretsUnlocked,
  requestSecretAccess,
  secretGate,
  withSecretGate,
} from './secrets/gate'
export { sampleVault } from './backend/sample'
export type { NativeSpeech } from './speech'
export type {
  HandoffPlace,
  HapticKind,
  NativeApp,
  NativeListen,
  NativeListenEvent,
  NativeHandwriting,
  NativeKey,
  NativeReminder,
  NativeScan,
  SpotlightEntry,
  SprintActivity,
} from './native/types'
export type { AppStoreOutcome, AppStoreProduct, AppStorePurchases } from './appStore'
export {
  DictationFailure,
  type DictationError,
  type DictationEvents,
  type DictationLang,
  type DictationStart,
  type NativeDictation,
} from './dictation'
export { pcmBase64 } from './dictation/memo'
export { Cloud, type CloudOptions, type SyncProvider, type SyncStatus } from './cloud/cloud'
export type { NetworkState, NetworkWatch, UnsentMirror } from './cloud/offline'
// Passkeys: what a host passes as `CloudOptions.passkeys`.
export {
  browserPasskeys,
  hostUnderRpId,
  PasskeyError,
  passkeysUsableHere,
  type PasskeyFailure,
  type PasskeyRunner,
  type PasskeySignal,
} from './cloud/passkeys'
// What a host that cannot run passkeys passes as `CloudOptions.passkeyHandoff`.
export {
  handoffChallenge,
  loopbackHandoff,
  HANDOFF_MS,
  type PasskeyHandoffAnswer,
  type PasskeyHandoffHost,
} from './cloud/handoff'
export { webUpdates, type WebUpdatesOptions } from './updates/web'
export { startCrashReports, type CrashReportsOptions, type NativeCrash } from './crash/reports'
export { keptAddress } from './updates/place'
export type { Updates, UpdateState } from './backend/types'
// The writing desk of the desktop app (docs/desk): what the shell and the client say to each other.
export type {
  Desk,
  DeskAction,
  DeskCapture,
  DeskKeyProblem,
  DeskSettings,
  DeskSprint,
  DeskState,
  DeskTray,
} from './desk/types'
// Which app this is, said to Shiro Cloud on every request (core, sync/client.ts).
export { clientTag, setClientTag } from '@shiro/core'
export { withCloud } from './cloud/backend'
export { windowFullscreen } from './focus/session'
export {
  anyUnsaved,
  closeBlocked,
  registerSaver,
  saveEverything,
  type Saver,
} from './composables/saving'
