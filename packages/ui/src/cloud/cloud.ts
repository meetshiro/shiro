import { HocuspocusProvider } from '@hocuspocus/provider'
import {
  CloudApi,
  CloudError,
  commentMembers,
  COMMENTS_FILE,
  DEFAULT_API,
  DEFAULT_SYNC,
  docFolders,
  docToVault,
  projectMaps,
  textsOf,
  vaultToDoc,
  Y,
  YDocFs,
  type DeviceStore,
  MemoryBlobStore,
  movePrivateFiles,
  PRIVATE_PATHS,
  PrivateRoutedFs,
  privateDocName,
  inboxDocName,
  RoleFs,
  type Account,
  type AccountAiSetups,
  type CloudProject,
  type Device,
  type PenName,
  type PenNamePhoto,
  type Shelf,
  type ProjectAccess,
  type ProjectOrigin,
  type ProjectRole,
  type ProjectSummary,
  type SignInMethod,
  type SignInPending,
  type VaultFs,
  type SharedProjectChoices,
  withClient,
  E2E_TITLE,
  E2ECardMismatchError,
  E2EProvider,
  e2eB64,
  manuscriptWords,
  openCard,
  sealCard,
  typeOf,
  type BookCard,
  type BookKeys,
  type CompileFinished,
  type E2EProviderOptions,
  type ProjectSnapshot,
  type ProjectType,
  type RestoreFiles,
  isLanguage,
  type PasskeyAssertion,
  type PasskeyCreationOptions,
  type PasskeyHandoffAssert,
  type PasskeyHandoffFinish,
  type PasskeyHandoffOptions,
  type PasskeyInfo,
  type PasskeyList,
  type PasskeyProofGiven,
  type PasskeyRequestOptions,
  type SecondStep,
  type SignInProviders,
} from '@shiro/core'
import { IndexeddbPersistence } from 'y-indexeddb'
import { markRaw, reactive } from 'vue'
import { SecretLockedError, type Secrets } from '../backend/types'
import { CloudBlobs, IndexedDbSpool } from './blobs'
import {
  IndexedDbFileCache,
  MirrorBuffer,
  keepDeviceBooks,
  keepFilesOver,
  loadDeviceBooks,
  loadFilesOver,
  noteChanged,
  pingCloud,
  pingDelay,
  type DeviceBook,
  type FileCache,
  type FilesOver,
  type NetworkState,
  type NetworkWatch,
  type Reach,
  type UnsentMirror,
} from './offline'
import { E2EBook, sealedFiles } from './e2e-book'
import { E2EDowngradedError, E2EKeys, e2eSyncStore, forgetE2ESync, hasE2ESync } from './e2e-keys'
import { onSecretsUnlocked } from '../secrets/gate'
import { passkeyAppOf, type PasskeyRunner } from './passkeys'
import {
  HANDOFF_MS,
  handoffPair,
  type PasskeyHandoffAnswer,
  type PasskeyHandoffHost,
} from './handoff'
import { SESSION_SECRET } from '../secrets/names'
import { rememberedSettingUp } from '../settingUpCache'
import {
  leaseClaims,
  peersFrom,
  parseShared,
  agentsFrom,
  detectDevice,
  PresenceSender,
  type AgentsInBook,
  type AwarenessLike,
  type Peer,
  type Spot,
  type SprintShare,
} from './presence'

const TOKEN = SESSION_SECRET
/** The account as last seen, kept in this app's storage: another window sees it change. */
export const ACCOUNT_KEY = 'shiro.account'
const ACCOUNT = ACCOUNT_KEY
/** A sign-in asked and not finished yet (PendingSignIn). */
const SIGN_IN = 'shiro.signIn'
/** How long Shiro Cloud lets a sign-in be finished. */
const SIGN_IN_MS = 15 * 60_000
/**
 * How long second-step passkey options fetched ahead are used: under the five minutes Shiro Cloud
 * keeps their challenge, with room for the sheet.
 */
export const SECOND_OPTIONS_FRESH = 4 * 60_000
const PROJECTS = 'shiro.cloudProjects'
const OFFLINE = 'shiro.offline'
/**
 * What this device last saw of each cloud Carnet: its pages and the page last open. Shiro Cloud
 * counts a Carnet's words, not its pages, and does not know where this writer was: Home's card
 * says both from here, once the Carnet has been opened on this device.
 */
const CARNETS = 'shiro.cloudCarnets'
type CarnetSeen = { pages: number; lastPage?: { id: string; name: string } }
/** Encrypted books whose copy on this device may hold changes Shiro Cloud does not have. */
const E2E_UNSENT = 'shiro.e2e.unsent'
/**
 * Every encrypted book this device has known (docs/sync/e2e.md, What it protects). Shiro Cloud
 * says which books are encrypted, and a device that only believed it would sync its readable
 * copy of one the day the answer changed. So the device keeps its own list, which only grows:
 * a book on it is opened encrypted or not at all.
 */
const E2E_KNOWN = 'shiro.e2e.books'
/** How long after a change an encrypted book's card (title, words) is written again. */
const CARD_AFTER_MS = 20_000
/** The origin of changes put back from the shell's mirror (offline.ts): not the writer's. */
const MIRRORED = Symbol('mirrored')

/** Home's line for a cloud book this device is setting up. */
function settingUpLine(id: string) {
  const s = rememberedSettingUp(id)
  return s ? { settingUp: s } : {}
}

function load<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}
function keep(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage may be blocked; the app still works this session.
  }
}

/**
 * A sign-in the writer asked for and has not finished: kept in this app's storage, so the wait
 * goes on after a reload, and so the web app knows the email's link when it opens in the browser
 * that asked.
 */
export interface PendingSignIn {
  /** Asked with until the sign-in is finished or expires. */
  request: string
  method: SignInMethod
  email?: string
  /** The pairing code an app on a device shows; not the code the email carries. */
  code: string
  /** When this app stops waiting, by this device's clock. */
  expiresAt: string
  /**
   * The provider's page took this very tab (the web): the sign-in is finished when the tab comes
   * back, or never.
   */
  here?: boolean
  /**
   * The sign-in sets the password it was asked with (a forgotten one chosen again): the wait says
   * so. Only that it does; the password itself is never kept.
   */
  password?: boolean
  /** The address is proven and the account asks for its second step, typed in this app. */
  second?: boolean
  /** The account has a passkey, which this app may take as the second step. */
  passkey?: boolean
  /**
   * The account has two-step sign-in with passkeys alone: no authenticator app, so the second
   * step is a passkey or a recovery code.
   */
  authenticator?: false
}

/** Waits `ms`, or less: until the window is looked at again, or `signal` is aborted. */
function pause(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    const seen = () => document.visibilityState === 'visible' && done()
    const done = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', seen)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done)
    // A browser slows the timers of a tab nobody looks at: coming back to it asks at once.
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', seen)
  })
}

/**
 * The answer of the handoff `id`, or null once `ms` have gone by or `signal` was aborted. An
 * answer for another handoff is ignored: the wait goes on, for this one's or until time is up.
 */
function answered(
  result: Promise<PasskeyHandoffAnswer>,
  id: string,
  signal: AbortSignal,
  ms: number,
): Promise<PasskeyHandoffAnswer | null> {
  return new Promise((resolve) => {
    const done = (a: PasskeyHandoffAnswer | null) => {
      clearTimeout(timer)
      signal.removeEventListener('abort', over)
      resolve(a)
    }
    const over = () => done(null)
    const timer = setTimeout(over, ms)
    signal.addEventListener('abort', over)
    if (signal.aborted) over()
    result.then(
      (a) => {
        if (a?.h === id && typeof a.code === 'string' && a.code) done(a)
      },
      () => undefined,
    )
  })
}

/** `full`: files wait because the owner's cloud storage is full. */
export type SyncStatus = 'connecting' | 'synced' | 'waiting' | 'offline' | 'full' | 'gone'

export interface CloudOptions {
  api?: string
  sync?: string
  /** Where the session token lives: the OS keychain on desktop. */
  secrets?: Secrets
  fetch?: typeof fetch
  /** This device's name, for the devices list. */
  device: string
  /** Keep offline copies of cloud projects in this app's IndexedDB (default: when available). */
  persist?: boolean
  /** How a project's websocket is made; tests pass a stand-in. */
  provider?: (o: {
    url: string
    name: string
    document: Y.Doc
    token: () => string
  }) => SyncProvider
  /** How long a first open waits for the project to come (20 s); tests wait less. */
  firstSyncMs?: number
  /**
   * How long it waits once the connection is made (2 min): a long book takes a while to come
   * whole, and giving up then sent the writer back to their projects with nothing said.
   */
  connectedSyncMs?: number
  /** How long a dropped connection stays unshown (RECONNECT_GRACE_MS); tests wait less. */
  reconnectGraceMs?: number
  /** How an encrypted book's connection is made (core E2EProvider); tests wait less. */
  e2e?: Pick<E2EProviderOptions, 'WebSocket' | 'flushDelay' | 'retryDelay' | 'settleDelay'>
  /** A human check for each sign-in started here (the web app's Turnstile); none elsewhere. */
  human?: () => Promise<string | undefined>
  /**
   * How this host runs a passkey (cloud/passkeys.ts): the browser's WebAuthn for the web app as a
   * page (`browserPasskeys()`), the phone shell's plugin later, a fake in tests. No default: a host
   * that passes nothing shows no passkeys and never asks Shiro Cloud about them.
   */
  passkeys?: PasskeyRunner
  /**
   * How this host hands a passkey to the system browser when it cannot run one itself
   * (cloud/handoff.ts): the desktop app by its loopback address, the extension by a message. No
   * default: a host that passes nothing offers no handoff. A host passes `passkeys` or this, never
   * both; given both, `passkeys` is used and no handoff is offered.
   */
  passkeyHandoff?: PasskeyHandoffHost
  /**
   * The shell's own watch of the network (the iPhone app's path monitor), which also says when it
   * is metered. Without one the browser's online and offline events are followed.
   */
  network?: NetworkWatch
  /**
   * Whether the app asks Shiro Cloud's `/v1/health` when the network comes back or a connection
   * drops, so a network that does not lead to it (a hotel's sign-in page) counts as offline. The
   * web and phone apps; off in tests, whose servers have no such page.
   */
  checkReach?: boolean
  /** Unsent changes kept by the shell outside the webview's storage (the iPhone app). */
  mirror?: UnsentMirror
  /** Where a book's files are kept on disk, by scope; IndexedDB by default when `persist`. */
  files?: (scope: string) => FileCache | null
}

/** What Shiro needs from a sync connection; HocuspocusProvider in the app. */
export interface SyncProvider {
  on(
    event: 'synced' | 'unsyncedChanges' | 'status' | 'stateless' | 'authenticationFailed',
    cb: (e: unknown) => void,
  ): unknown
  unsyncedChanges: number
  isSynced: boolean
  /** Presence (presence.ts): who else is in the project, over the same connection. */
  awareness?: AwarenessLike | null
  /** Changes are sent at most this often, merged into one message (HocuspocusProvider's own). */
  configuration?: { flushDelay?: number | false }
  /** Sends what waits now. */
  flushPendingUpdates?(): void
  /** Tries the connection again now, past the wait its retries had grown to. */
  connect?(): unknown
  /** An encrypted book: the storage is full, changes wait on this device. */
  isFull?: boolean
  destroy(): void
}

/**
 * How often a device sends its changes (docs/coediting/README.md, Cost). Live editing writes
 * each keystroke into the document, and the provider merges what came in the meantime into one
 * message: every half second while another writer is in the same scene to watch it, every two
 * seconds otherwise (about what autosave sent before). The server's work is per message.
 */
export const LIVE_FLUSH_MS = 500
export const QUIET_FLUSH_MS = 2000
/** Away after this long without a key, click or scroll, or with the window hidden this long. */
export const AWAY_IDLE_MS = 5 * 60 * 1000
export const AWAY_HIDDEN_MS = 60 * 1000

/**
 * How long this device waits before reconnecting after its sync socket closed: its own random
 * 250 ms to 2 s, picked when a book opens. The provider's default is one second for everyone, so
 * after a deploy of Shiro Cloud every device came back in the same instant; spread over two
 * seconds, the server loads their books one after the other.
 */
export const RETRY_MIN_MS = 250
export const RETRY_MAX_MS = 2000
export const retryDelay = (random = Math.random) =>
  Math.round(RETRY_MIN_MS + random() * (RETRY_MAX_MS - RETRY_MIN_MS))

/**
 * A connection that drops and is back within this long is not shown as "connecting": a deploy
 * of Shiro Cloud moves every book to its next copy in about a second, and nothing is lost.
 */
export const RECONNECT_GRACE_MS = 3000

interface Open {
  doc: Y.Doc
  fs: YDocFs
  blobs: CloudBlobs
  provider: SyncProvider | null
  local: IndexeddbPersistence | null
  /** This device's place in the project, shared with the others in it. */
  presence: { sender: PresenceSender; stop: () => void } | null
  /** The writer's own document for this project: conversations, drafts, private comments. */
  mine: { doc: Y.Doc; provider: SyncProvider | null; local: IndexeddbPersistence | null } | null
  /** What the rest of Shiro reads and writes: the project, with private paths in `mine`. */
  vault: VaultFs
  /**
   * The writer's own files that their role keeps out of the shared book (what they cut to the
   * stash, safety snapshots of their text), on this device only.
   */
  own: IndexeddbPersistence | null
  /** An end-to-end encrypted book: its keys, files and restore points (e2e-book.ts). */
  e2e: E2EBook | null
  /** Stops what was started for an encrypted book (its card's timer, its listeners). */
  stop?: () => void
  /** Stops following the writer's changes (Cloud.follow). */
  unfollow?: () => void
}

/**
 * The writer's Shiro account and cloud projects (spec section 12). Nothing here reaches a Shiro
 * server until the writer signs in; Offline mode keeps it from reaching one at all.
 */
export class Cloud {
  readonly api: CloudApi
  readonly state = reactive({
    account: null as Account | null,
    /** True once the saved session was checked. */
    ready: false,
    offlineMode: load<boolean>(OFFLINE) ?? false,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    /** The open cloud project's sync. */
    sync: null as null | { id: string; status: SyncStatus; waiting: number },
    /** Counts each new projects list, so roles read from it stay reactive. */
    listed: 0,
    /**
     * The last change Shiro Cloud did not keep because the writer's role does not reach it: the
     * device still has it, the project does not. Said to the writer (AccountButton).
     */
    refused: null as null | { id: string; at: number },
    /**
     * The last file an outside agent exported from a cloud project, as Shiro Cloud said it: the
     * agent's name, the file's name and its path in the project (`Exports/…`). Shown to the writer
     * with a download (stores/presence).
     */
    exported: null as null | { id: string; by: string; name: string; path: string; at: number },
    /** The other writers in the open cloud project, and where they are (presence.ts). */
    peers: [] as Peer[],
    /** Outside agents (MCP) at work in the open cloud project, as Shiro Cloud says (presence.ts). */
    agents: null as AgentsInBook | null,
    /**
     * Signed in, but the session token is in a keychain macOS has not opened yet. Like Offline
     * mode: the cached account and projects stay, device copies work, nothing reaches Shiro's
     * servers, and nothing is forgotten. Ends when the writer opens the keychain.
     */
    locked: false,
    /**
     * A sign-in asked here has its address proven, and the account has two-step sign-in: the
     * app now asks for the code of the writer's authenticator app (`signInSecondStep`).
     */
    secondStep: false,
    /**
     * The second step asked (`secondStep`, or the link page's) may be a passkey: the account has
     * one. Whether the app offers it also takes `passkeys`.
     */
    secondPasskey: false,
    /**
     * The second step asked may be a code from the authenticator app. False for an account with
     * two-step sign-in by passkeys alone: then it is a passkey or a recovery code.
     */
    secondAuthenticator: true,
    /**
     * The passkeys' RP ID once this app offers passkeys: the host can run them, Shiro Cloud
     * names an RP ID, and this page may use it. Null until then, and for good where any is missing.
     */
    passkeys: null as string | null,
    /**
     * Counts the calls Shiro Cloud refused because the account's address is not confirmed yet:
     * each one is a moment to ask for the code.
     */
    unconfirmedStops: 0,
    /**
     * An encrypted book holds a stored change this device could not open: another device's key
     * is not this one's, or the stored book was altered. This copy does not settle until the
     * change comes whole. Said to the writer.
     */
    unreadable: null as null | { id: string; at: number },
    /**
     * A large part of an encrypted book was just removed on this device, and a restore point was
     * kept first (`checkpoint`): said to the writer, who can bring the book back to it.
     */
    dropped: null as null | { id: string; checkpoint: string; at: number },
    /**
     * A book this device knows as encrypted is no longer listed as one by Shiro Cloud, or lost
     * its key there. It was not opened, so nothing of it was sent readable. Said to the writer.
     */
    downgraded: null as null | { id: string; at: number },
    /**
     * Shiro Cloud answered an encrypted book with another book's key and card (EE-22). It was
     * not opened. Said to the writer.
     */
    mismatched: null as null | { id: string; at: number },
    /**
     * An encrypted book's log came with a hole: a change another device made is missing, though
     * a later one says it was stored before (EE-19). This copy does not settle. Said to the writer.
     */
    withheld: null as null | { id: string; at: number },
    /**
     * Whether Shiro Cloud can be reached (offline.ts): `away` when the network is up and does not
     * lead to it. `online` above is true only when this is `online`.
     */
    reach: (typeof navigator === 'undefined' || navigator.onLine ? 'online' : 'offline') as Reach,
    /** The network is cellular or in Low Data Mode, as the shell says: big downloads wait. */
    metered: false,
    /** The cloud books each account keeps on this device (offline.ts DeviceBook). */
    books: loadDeviceBooks(),
    /** Whether a downloaded book's files come over any network or on Wi-Fi only. */
    filesOver: loadFilesOver() as FilesOver,
  })
  /** The encryption of the writer's encrypted books on this device (docs/sync/e2e.md). */
  readonly e2e: E2EKeys
  private _token: string | null = null
  /** The second step's passkey options, fetched before the press (`prepareSecondPasskey`). */
  private secondReady: { key: string; at: number; options: PasskeyRequestOptions } | null = null
  /** Counts fetches and uses of those options: a fetch that lands after another is stale. */
  private secondRound = 0
  private unsent = new Set<string>(load<string[]>(E2E_UNSENT) ?? [])
  /** The encrypted books this device has known (E2E_KNOWN): never opened readable. */
  private pinned = new Set<string>([
    ...(load<string[]>(E2E_KNOWN) ?? []),
    ...this.unsent,
    ...(load<CloudProject[]>(PROJECTS) ?? []).filter((p) => p.e2e).map((p) => p.id),
  ])
  /** Of the books last listed, the encrypted ones. */
  private sealed = new Set<string>(
    (load<CloudProject[]>(PROJECTS) ?? [])
      .filter((p) => p.e2e || this.pinned.has(p.id))
      .map((p) => p.id),
  )
  private cards = new Map<string, { sealed: string; card: BookCard }>()
  /** Covers of books not open here, fetched for Home, by `<project>/<hash>`. */
  private covers = new Map<string, Promise<Uint8Array>>()
  private known = new Set<string>((load<CloudProject[]>(PROJECTS) ?? []).map((p) => p.id))
  private opened = new Map<string, Open>()
  private readonly o: CloudOptions
  /** The fetch the app was given, for the reach check (`/v1/health`), sent without the session. */
  private readonly rawFetch: typeof fetch
  /** The network itself is up, by the shell's watch or the browser's events. */
  private netUp = typeof navigator === 'undefined' ? true : navigator.onLine
  private pingTimer: ReturnType<typeof setTimeout> | null = null
  private pingTries = 0
  private suspectTimer: ReturnType<typeof setTimeout> | null = null
  /** When the writer last changed each open book, for when its sending can be trusted as done. */
  private lastLocal = new Map<string, number>()
  private sentTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly mirrorBuf: MirrorBuffer | null
  private booksTimer: ReturnType<typeof setTimeout> | null = null

  constructor(o: CloudOptions) {
    this.o = o
    const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a))
    this.rawFetch = f
    this.mirrorBuf = o.mirror ? new MirrorBuffer(o.mirror, (u) => Y.mergeUpdates(u)) : null
    this.api = new CloudApi({
      base: o.api ?? DEFAULT_API,
      token: () => this._token,
      // No request at all while the token is locked: it would go out signed in as nobody. And
      // none in Offline mode, whatever part of the app asks: that is what the mode promises.
      fetch: ((...a: Parameters<typeof fetch>) =>
        this.state.locked
          ? Promise.reject(new CloudError(0, 'locked', 'The keychain is locked'))
          : this.state.offlineMode
            ? Promise.reject(new CloudError(0, 'offline', 'Offline mode is on'))
            : f(...a)) as typeof fetch,
      onUnconfirmed: () => void this.state.unconfirmedStops++,
      human: o.human,
    })
    this.e2e = new E2EKeys(this.api, o.secrets)
    // The keychain opened (for this or another secret): reconnect.
    onSecretsUnlocked(() => {
      if (this.state.locked) void this.restore()
    })
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        // Leaving the window: what waits goes now, and nobody sees a stale place.
        const hidden = document.visibilityState === 'hidden'
        // Hidden, nobody follows this writer's cursor; shown again, it is back.
        for (const p of this.opened.values()) p.presence?.sender.hide(hidden)
        // Back in the app after a while away: ask again whether Shiro Cloud answers.
        if (!hidden && this.state.reach === 'away') void this.verifyReach()
        if (!hidden) return
        // What the shell keeps of unsent changes, and the books' record, are written now.
        void this.mirrorBuf?.flush()
        this.saveBooks()
        for (const p of this.opened.values()) {
          p.provider?.flushPendingUpdates?.()
          p.mine?.provider?.flushPendingUpdates?.()
        }
      })
    if (typeof window !== 'undefined') this.watchAway()
    // The network: the shell's own watch where it has one (it also says when it is metered), the
    // browser's events otherwise.
    if (o.network) o.network.watch((n) => this.heardNetwork(n))
    if (typeof window !== 'undefined' && !o.network) {
      window.addEventListener('online', () => this.heardNetwork({ online: true, metered: false }))
      window.addEventListener('offline', () => this.heardNetwork({ online: false, metered: false }))
    }
    if (o.checkReach && this.netUp) setTimeout(() => void this.verifyReach(), 0)
    if (typeof window !== 'undefined') {
      // Leaving with changes not uploaded yet: they stay in the device copy and go up next
      // time, so nothing is asked. The browser asks only for changes that copy does not hold
      // (no device storage): those are lost on closing. Asked for any upload still waiting,
      // the writer was warned on nearly every close, right after typing, for nothing.
      window.addEventListener('beforeunload', (e) => {
        // What the provider holds for its next batch (live editing) goes out now.
        for (const p of this.opened.values()) {
          p.provider?.flushPendingUpdates?.()
          p.mine?.provider?.flushPendingUpdates?.()
        }
        if (!this.unkept) return
        e.preventDefault()
        e.returnValue = ''
      })
    }
  }

  /** The sync host, for the sockets that are not a book's (dictation). */
  get syncUrl() {
    return this.o.sync ?? DEFAULT_SYNC
  }

  /** The session token, for hosted AI calls the writer makes. Null when Shiro may not be reached. */
  get token() {
    return this.reachable ? this._token : null
  }

  get signedIn() {
    return !!this.state.account
  }
  /** Allowed to reach Shiro's servers right now. */
  get reachable() {
    return !!this._token && !this.state.offlineMode && this.state.online
  }

  // ---------------------------------------------------------------- the network (offline.ts)

  /** The network changed, as the shell or the browser says. */
  private heardNetwork(n: NetworkState) {
    this.state.metered = n.metered
    const was = this.netUp
    this.netUp = n.online
    if (!n.online) {
      if (this.pingTimer) clearTimeout(this.pingTimer)
      this.pingTimer = null
      this.state.online = false
      this.state.reach = 'offline'
      return
    }
    // Back: trusted at once, as before, and checked behind (a network may lead nowhere).
    if (!was || !this.state.online) this.cameOnline()
    if (this.o.checkReach) void this.verifyReach()
  }

  private cameOnline() {
    this.state.online = true
    this.state.reach = 'online'
    this.pingTries = 0
    this.connectOpened()
    // A connection that kept failing while offline waits longer each time (up to half a
    // minute): it tries again now that the network is back.
    const again = (p: SyncProvider | null | undefined) => {
      try {
        void Promise.resolve(p?.connect?.()).catch(() => undefined)
      } catch {
        // A stand-in without a socket.
      }
    }
    for (const p of this.opened.values()) {
      again(p.provider)
      again(p.mine?.provider)
    }
    for (const p of this.opened.values()) void p.blobs.flush()
    void this.personal?.blobs.flush()
    // What waits in books not open goes now, and downloaded books catch up.
    if (this.reachable) {
      void this.sendWaiting().catch(() => undefined)
      void this.refreshKept().catch(() => undefined)
    }
  }

  /**
   * Asks Shiro Cloud whether it answers (`/v1/health`). While it does not, the app counts as
   * offline (`reach` away) and asks again, less and less often; once it answers, it is online
   * and what waited goes. Resolves with the answer.
   */
  async verifyReach(): Promise<boolean> {
    if (!this.o.checkReach || this.state.offlineMode || !this.netUp) return this.state.online
    if (this.pingTimer) clearTimeout(this.pingTimer)
    this.pingTimer = null
    const ok = await pingCloud(this.api.base, this.rawFetch)
    if (!this.netUp) return false
    if (ok) {
      this.pingTries = 0
      if (!this.state.online || this.state.reach !== 'online') this.cameOnline()
      return true
    }
    this.state.online = false
    this.state.reach = 'away'
    this.pingTimer = setTimeout(() => void this.verifyReach(), pingDelay(this.pingTries++))
    return false
  }

  /** A connection dropped while online: if it stays down a moment, ask whether Shiro Cloud answers. */
  private suspect() {
    if (!this.o.checkReach || !this.state.online || this.suspectTimer) return
    this.suspectTimer = setTimeout(() => {
      this.suspectTimer = null
      const down = [...this.opened.values()].some((p) => p.provider && !p.provider.isSynced)
      if (down) void this.verifyReach()
    }, 4000)
  }

  // ---------------------------------------------------------------- books on this device

  /** This account's books on this device, by id. */
  deviceBooks(): Record<string, DeviceBook> {
    const me = this.state.account?.id
    return (me && this.state.books[me]) || {}
  }

  deviceBook(id: string): DeviceBook | null {
    return this.deviceBooks()[id] ?? null
  }

  /** Whether a book can open here without a connection: a copy is on this device. */
  onDevice(id: string) {
    return this.opened.has(id) || !!this.deviceBook(id)?.since
  }

  /** Open in this session (its copy is in use). */
  isOpen(id: string) {
    return this.opened.has(id)
  }

  private setBook(id: string, patch: Partial<Record<keyof DeviceBook, unknown>>) {
    const me = this.state.account?.id
    if (!me) return
    const mine = (this.state.books[me] ??= {})
    const next = { ...(mine[id] ?? {}), ...patch } as Record<string, unknown>
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]
    mine[id] = next as unknown as DeviceBook
    this.saveBooksSoon()
  }

  private dropBook(id: string) {
    const me = this.state.account?.id
    const mine = me ? this.state.books[me] : undefined
    if (!mine?.[id]) return
    delete mine[id]
    this.saveBooksSoon()
  }

  private saveBooksSoon() {
    this.booksTimer ??= setTimeout(() => this.saveBooks(), 400)
  }

  private saveBooks() {
    if (this.booksTimer) clearTimeout(this.booksTimer)
    this.booksTimer = null
    keepDeviceBooks(JSON.parse(JSON.stringify(this.state.books)))
  }

  /** Files of downloaded books come now: on Wi-Fi, or on any network if the writer said so. */
  get filesNow() {
    return this.state.filesOver === 'always' || !this.state.metered
  }

  setFilesOver(v: FilesOver) {
    this.state.filesOver = v
    keepFilesOver(v)
    if (this.filesNow && this.reachable) void this.refreshKept(true).catch(() => undefined)
  }

  /** Where a book's (or the inbox's) files are kept on disk: none for encrypted books. */
  private filesFor(scope: string): FileCache | null {
    if (this.o.files) return this.o.files(scope)
    const persist = this.o.persist ?? typeof indexedDB !== 'undefined'
    return persist ? new IndexedDbFileCache(scope) : null
  }

  private mirrorName(name: string) {
    return `${this.state.account?.id ?? 'guest'}.${name}`
  }

  /**
   * Changes the shell kept of a document (`mirror`) go back into it as it opens: the webview's
   * copy may have lost them. What it still had takes them as nothing new.
   */
  private async replay(doc: Y.Doc, id: string, name: string) {
    if (!this.mirrorBuf) return
    const updates = await this.mirrorBuf.read(this.mirrorName(name))
    if (!updates.length) return
    for (const u of updates) {
      try {
        Y.applyUpdate(doc, u, MIRRORED)
      } catch {
        // One that does not read is skipped; the rest still come back.
      }
    }
    this.noteWaiting(id)
  }

  /**
   * Follows the writer's own changes to an open book's document: the book is marked as holding
   * changes not sent yet (what they changed, from when), and the shell keeps a copy of each. What
   * came from Shiro Cloud, the device's copy or the shell's is not the writer's change.
   */
  private follow(id: string, doc: Y.Doc, name: string, main: boolean): () => void {
    const update = (u: Uint8Array, _origin: unknown, _doc: unknown, tr: Y.Transaction) => {
      if (!tr.local) return
      this.lastLocal.set(id, Date.now())
      this.mirrorBuf?.add(this.mirrorName(name), u)
      if (!main) this.noteWaiting(id)
    }
    doc.on('update', update)
    if (!main) return () => doc.off('update', update)
    const files = projectMaps(doc).files
    const texts = textsOf(doc)
    const deep = (events: Y.YEvent<Y.AbstractType<unknown>>[], tr: Y.Transaction) => {
      if (!tr.local) return
      const keys = new Set<string>()
      for (const e of events) {
        if (e.target === files) for (const k of (e as Y.YMapEvent<Y.Text>).keysChanged) keys.add(k)
        else if (typeof e.path[0] === 'string') keys.add(e.path[0])
      }
      this.noteWaiting(
        id,
        [...keys].map((k) => texts.pathOf(k) ?? k),
      )
    }
    files.observeDeep(deep)
    // A change outside the texts (a picture, a folder, a board) still waits to be sent.
    const other = (_u: Uint8Array, _o: unknown, _d: unknown, tr: Y.Transaction) => {
      if (tr.local) this.noteWaiting(id)
    }
    doc.on('update', other)
    return () => {
      doc.off('update', update)
      doc.off('update', other)
      files.unobserveDeep(deep)
    }
  }

  /** The book holds changes Shiro Cloud does not have yet: since when, and which texts. */
  private noteWaiting(id: string, paths?: string[]) {
    const b = this.deviceBook(id)
    const changed = paths?.length ? noteChanged(b?.changed, paths) : b?.changed
    if (b?.waiting && changed === b.changed) return
    this.setBook(id, {
      since: b?.since ?? Date.now(),
      waiting: b?.waiting ?? Date.now(),
      ...(changed ? { changed } : {}),
    })
  }

  /**
   * Whether everything this device wrote in an open book has reached Shiro Cloud: both its
   * documents in sync with nothing unsent, no file waiting, and the writer quiet long enough for
   * the provider to have sent their last change.
   */
  private sentCheck(id: string) {
    const open = this.opened.get(id)
    if (!open || open.e2e) return
    const ok = (p: SyncProvider | null | undefined) => !!p && p.isSynced && !p.unsyncedChanges
    if (!ok(open.provider) || (open.mine && !ok(open.mine.provider)) || open.blobs.waiting) return
    const quiet = (this.lastLocal.get(id) ?? 0) + QUIET_FLUSH_MS + 500 - Date.now()
    if (quiet > 0) {
      clearTimeout(this.sentTimers.get(id))
      this.sentTimers.set(
        id,
        setTimeout(() => this.sentCheck(id), quiet),
      )
      return
    }
    this.noteSent(id)
  }

  /** Shiro Cloud has everything of the book this device wrote: when, and nothing waits. */
  private noteSent(id: string) {
    const b = this.deviceBook(id)
    const now = Date.now()
    // In sync and staying so: the time is written again only now and then.
    if (b && !b.waiting && b.sent && now - b.sent < 30_000) return
    this.setBook(id, {
      since: b?.since ?? now,
      sent: now,
      fresh: now,
      waiting: undefined,
      changed: undefined,
    })
    const me = this.state.account?.id
    void this.mirrorBuf?.clear(this.mirrorName(id))
    if (me) void this.mirrorBuf?.clear(this.mirrorName(privateDocName(id, me)))
  }

  /** The hashes of a book's files worth keeping on disk: all but Shiro's own cache. */
  private fileHashes(doc: Y.Doc): string[] {
    const out: string[] = []
    for (const [path, ref] of projectMaps(doc).blobs)
      if (ref?.hash && !path.startsWith('.shiro/cache')) out.push(ref.hash)
    return out
  }

  /** What a book takes on this device: its documents and the files kept on disk. */
  async measure(id: string): Promise<number | null> {
    const open = this.opened.get(id)
    if (!open) return this.deviceBook(id)?.bytes ?? null
    const docs =
      Y.encodeStateAsUpdate(open.doc).byteLength +
      (open.mine ? Y.encodeStateAsUpdate(open.mine.doc).byteLength : 0)
    const files = (await open.blobs.stored()).bytes
    this.setBook(id, { since: this.deviceBook(id)?.since ?? Date.now(), bytes: docs + files })
    return docs + files
  }

  private syncing = new Map<string, Promise<void>>()

  /**
   * Brings a book's copy on this device up to date with Shiro Cloud, and sends what it holds,
   * without opening it: its documents from the device's storage (and the shell's mirror), a
   * connection until both are in sync, then nothing kept open. `files`: its files come onto
   * disk too, on Wi-Fi unless the writer said otherwise. A book never on this device comes
   * whole: that is how it is downloaded.
   */
  private quietSync(id: string, o: { ms?: number; files?: boolean } = {}): Promise<void> {
    const me = this.state.account?.id
    if (!me || this.opened.has(id) || this.isE2E(id) || !this.reachable) return Promise.resolve()
    const running = this.syncing.get(id)
    if (running) return running
    const ms = o.ms ?? 60_000
    const run = (async () => {
      const persist = this.o.persist ?? typeof indexedDB !== 'undefined'
      const doc = new Y.Doc()
      const mineDoc = new Y.Doc()
      const local = persist ? new IndexeddbPersistence(`shiro-${me}-${id}`, doc) : null
      const mineLocal = persist
        ? new IndexeddbPersistence(`shiro-${me}-${id}-private`, mineDoc)
        : null
      if (local) await local.whenSynced
      if (mineLocal) await mineLocal.whenSynced
      await this.replay(doc, id, id)
      await this.replay(mineDoc, id, privateDocName(id, me))
      const p = this.providerFor(id, doc)
      const pm = this.providerFor(id, mineDoc, privateDocName(id, me))
      try {
        await synced(p, this.o.firstSyncMs ?? 20000, ms)
        await synced(pm, this.o.firstSyncMs ?? 20000, ms)
        if (!p.isSynced) return
        await uploaded(p, ms).catch(() => undefined)
        await uploaded(pm, ms).catch(() => undefined)
        const all = p.isSynced && !p.unsyncedChanges && pm.isSynced && !pm.unsyncedChanges
        if (!projectMaps(doc).files.size) return
        if (all) this.noteSent(id)
        let files = 0
        if (o.files && this.filesNow) {
          const blobs = new CloudBlobs(
            { get: (h) => this.api.getBlob(id, h), put: (h, d) => this.api.putBlob(id, h, d) },
            () => this.reachable,
            null,
            () => {},
            undefined,
            this.filesFor(`${me}-${id}`),
          )
          await blobs.prefetch(this.fileHashes(doc))
          files = (await blobs.stored()).bytes
        } else
          files =
            (
              await this.filesFor(`${me}-${id}`)
                ?.size()
                .catch(() => null)
            )?.bytes ?? 0
        this.setBook(id, {
          since: this.deviceBook(id)?.since ?? Date.now(),
          fresh: Date.now(),
          bytes:
            Y.encodeStateAsUpdate(doc).byteLength +
            Y.encodeStateAsUpdate(mineDoc).byteLength +
            files,
        })
      } finally {
        p.destroy()
        pm.destroy()
        await local?.destroy().catch(() => undefined)
        await mineLocal?.destroy().catch(() => undefined)
      }
    })().finally(() => this.syncing.delete(id))
    this.syncing.set(id, run)
    return run
  }

  /**
   * Downloads a book to keep on this device (Settings › Offline), or stops keeping it up to date
   * (its copy stays until removed). Kept books catch up whenever the app is online. Resolves once
   * the copy is here, when it can come now.
   */
  async keepOffline(id: string, on: boolean) {
    if (!on) return this.setBook(id, { kept: undefined })
    this.setBook(id, { kept: true })
    if (!this.reachable) return
    const open = this.opened.get(id)
    if (open) {
      if (this.filesNow && !open.e2e) await open.blobs.prefetch(this.fileHashes(open.doc))
      await this.measure(id)
      return
    }
    await this.quietSync(id, { ms: 120_000, files: true })
  }

  private keptAt = 0

  /** Brings every downloaded book up to date, at most every ten minutes unless `now`. */
  async refreshKept(now = false) {
    if (!this.reachable || (!now && Date.now() - this.keptAt < 10 * 60_000)) return
    this.keptAt = Date.now()
    for (const [id, b] of Object.entries(this.deviceBooks())) {
      if (!b.kept || !this.reachable) continue
      const open = this.opened.get(id)
      if (open) {
        if (this.filesNow && !open.e2e)
          await open.blobs.prefetch(this.fileHashes(open.doc)).catch(() => 0)
      } else await this.quietSync(id, { files: true }).catch(() => undefined)
    }
  }

  /**
   * Sends what this device holds and Shiro Cloud does not, in every book (the iPhone app does it
   * as the writer leaves it, and when the system wakes it to). Resolves with whether everything
   * went, within about `ms`.
   */
  async sendWaiting(ms = 25_000): Promise<boolean> {
    await this.mirrorBuf?.flush()
    this.saveBooks()
    if (!this.reachable) return !this.anyWaiting()
    const ids = Object.entries(this.deviceBooks())
      .filter(([, b]) => b.waiting)
      .map(([id]) => id)
    await Promise.all(
      ids.map(async (id) => {
        const open = this.opened.get(id)
        if (!open) return this.quietSync(id, { ms })
        await open.blobs.flush().catch(() => undefined)
        open.provider?.flushPendingUpdates?.()
        open.mine?.provider?.flushPendingUpdates?.()
        if (open.provider) await uploaded(open.provider, ms).catch(() => undefined)
        if (open.mine?.provider) await uploaded(open.mine.provider, ms).catch(() => undefined)
        this.lastLocal.delete(id)
        this.sentCheck(id)
      }),
    )
    if (this.personal) {
      await this.personal.blobs.flush().catch(() => undefined)
      this.personal.provider?.flushPendingUpdates?.()
    }
    return !this.anyWaiting()
  }

  /** Some book on this device holds changes Shiro Cloud does not have. */
  anyWaiting() {
    return Object.values(this.deviceBooks()).some((b) => !!b.waiting) || this.waiting > 0
  }

  /**
   * Takes a book's copy off this device (Settings › Offline). Never while it holds changes Shiro
   * Cloud does not have, and not the book open on screen (`open`).
   */
  async removeCopy(id: string, current = false): Promise<'done' | 'waiting' | 'open'> {
    const me = this.state.account?.id
    if (!me) return 'done'
    const open = this.opened.get(id)
    const unsent = (p: SyncProvider | null | undefined) =>
      !p || !p.isSynced || p.unsyncedChanges > 0
    if (this.deviceBook(id)?.waiting) return 'waiting'
    if (
      open &&
      (unsent(open.provider) || (open.mine && unsent(open.mine.provider)) || open.blobs.waiting)
    )
      return 'waiting'
    if (open && current) return 'open'
    if (open) {
      open.presence?.stop()
      open.stop?.()
      open.provider?.destroy()
      open.mine?.provider?.destroy()
      await open.local?.destroy().catch(() => undefined)
      await open.mine?.local?.destroy().catch(() => undefined)
      await open.own?.destroy().catch(() => undefined)
      this.opened.delete(id)
      if (this.state.sync?.id === id) this.state.sync = null
    }
    await this.syncing.get(id)?.catch(() => undefined)
    await dropCopies(me, id)
    await this.filesFor(`${me}-${id}`)
      ?.clear()
      .catch(() => undefined)
    void this.mirrorBuf?.clear(this.mirrorName(id))
    void this.mirrorBuf?.clear(this.mirrorName(privateDocName(id, me)))
    this.dropBook(id)
    return 'done'
  }

  private seeded = false

  /**
   * Books opened here before this record was kept are on the device too: their copies are found
   * by name (`shiro-<account>-<book>`), where the browser can list its databases.
   */
  private async seedDevice(ids: Set<string>) {
    const me = this.state.account?.id
    if (this.seeded || !me || typeof indexedDB === 'undefined' || !indexedDB.databases) return
    this.seeded = true
    const names = await indexedDB.databases().catch(() => [])
    const prefix = `shiro-${me}-`
    for (const { name } of names) {
      if (!name?.startsWith(prefix)) continue
      const id = name.slice(prefix.length)
      if (ids.has(id) && !this.deviceBook(id)) this.setBook(id, { since: Date.now() })
    }
  }

  private restoring: Promise<void> | null = null

  /**
   * Restores a saved session. Calls the server only if the writer signed in before. Never opens
   * the keychain: a locked token keeps the cached account, as offline (`state.locked`).
   */
  restore(): Promise<void> {
    this.restoring ??= this.restoreOnce().finally(() => (this.restoring = null))
    return this.restoring
  }

  private async restoreOnce() {
    try {
      let token: string | null
      try {
        token = (await this.o.secrets?.get(TOKEN, { ask: false })) ?? null
      } catch (e) {
        if (!(e instanceof SecretLockedError)) throw e
        // Locked is not signed out: keep the account as last seen, call nobody.
        const cached = load<Account>(ACCOUNT)
        if (cached) {
          this.state.account = cached
          this.state.locked = true
        }
        return
      }
      this.state.locked = false
      this._token = token
      // Signed out, with a sign-in asked a moment ago: it may have been finished while this
      // window was away (the provider's page took the tab, or the app was closed).
      if (!this._token) return void (await this.collectSignIn())
      this.state.account = load<Account>(ACCOUNT)
      await this.e2e.restore(this.state.account?.id ?? null)
      if (!this.reachable) return
      const account = await this.api.me()
      this.state.account = account
      keep(ACCOUNT, account)
      await this.e2e.restore(account.id)
    } catch (e) {
      if (e instanceof CloudError && e.status === 401) await this.forget()
    } finally {
      this.state.ready = true
    }
  }

  /**
   * A writer's action needs the session (Send on a Shiro Cloud model): explains, opens the
   * keychain, and reconnects. False when it stays locked.
   */
  async reconnect(): Promise<boolean> {
    if (!this.state.locked) return true
    try {
      await this.o.secrets?.get(TOKEN, { ask: true })
    } catch {
      return false
    }
    await this.restore()
    return !this.state.locked
  }

  /** Reads the account again, after a checkout in the browser. */
  async refresh() {
    if (!this.reachable) return
    const account = await this.api.me().catch(() => null)
    if (!account) return
    this.state.account = account
    keep(ACCOUNT, account)
    // A bigger plan, or files deleted: what waited for room goes now.
    for (const p of this.opened.values()) void p.blobs.flush()
  }

  /**
   * Starts a sign-in and waits for the writer to finish it. Google and Apple return a page to
   * open; email sends a code to type here (`signInWithCode`) and a link. Resolves with the
   * account, or null if it expired or `signal` was aborted. `here`: `open` takes this very tab to
   * the provider (the web).
   */
  async signIn(
    method: SignInMethod,
    opts: {
      email?: string
      newsletter?: boolean
      /** For email: the password set once the email proves the address (a forgotten one). */
      password?: string
      locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      open?: (url: string) => void
      here?: boolean
      /** Called once the sign-in has started, with the code to show. */
      started?: (p: SignInPending) => void
    },
    signal?: AbortSignal,
    every = 2000,
  ): Promise<Account | null> {
    const pending = await this.api.startSignIn({
      method,
      email: opts.email,
      newsletter: opts.newsletter ?? false,
      ...(opts.password ? { password: opts.password } : {}),
      locale: opts.locale,
      device: this.o.device,
    })
    // Given up while it was on its way (the web's human check waited for a click): nothing is
    // kept, and no provider's page takes the tab.
    if (signal?.aborted) return null
    keep(SIGN_IN, {
      request: pending.request,
      method,
      email: opts.email,
      code: pending.code,
      // By this device's clock, which is the one `pendingSignIn` reads: a clock that runs ahead
      // of Shiro Cloud's must not end the wait before it starts. Shiro Cloud has the last word.
      expiresAt: new Date(Date.now() + SIGN_IN_MS).toISOString(),
      ...(opts.here && pending.url ? { here: true } : {}),
      ...(opts.password ? { password: true } : {}),
    } satisfies PendingSignIn)
    opts.started?.(pending)
    if (pending.url) opts.open?.(pending.url)
    return this.awaitSignIn(pending.request, signal, every, every)
  }

  /** The sign-in asked from this app and not finished yet, if it can still be. */
  get pendingSignIn(): PendingSignIn | null {
    const p = load<PendingSignIn>(SIGN_IN)
    if (!p?.request) return null
    if (Date.parse(p.expiresAt) > Date.now()) return p
    keep(SIGN_IN, null)
    return null
  }

  /** Waits again for the sign-in asked before this window was loaded. Null when there is none. */
  async resumeSignIn(signal?: AbortSignal, every = 2000): Promise<Account | null> {
    const p = this.pendingSignIn
    // Its second step was already asked before the reload: asked again at once.
    if (p?.second) {
      this.state.secondStep = true
      this.state.secondPasskey = !!p.passkey
      this.state.secondAuthenticator = p.authenticator !== false
    }
    return p ? this.awaitSignIn(p.request, signal, every, 0) : null
  }

  /** The writer gave up on the sign-in they asked for. */
  forgetSignIn() {
    keep(SIGN_IN, null)
    this.state.secondStep = false
    this.state.secondPasskey = false
    this.state.secondAuthenticator = true
  }

  /**
   * The code from the email, typed here: the account once signed in, the tries left after a wrong
   * code, or null when the sign-in is over (too late, or too many wrong codes) and a new one has
   * to be asked.
   */
  async signInWithCode(code: string): Promise<Account | { left: number } | 'second' | null> {
    const p = this.pendingSignIn
    if (!p) return null
    const r = await this.api.signInWithCode(p.request, code)
    if (r.state === 'done') return this.signedInAs(r.token, r.account)
    if (r.state === 'wrong') return { left: r.left }
    if (r.state === 'second') {
      this.askSecondStep(r.passkey, r.authenticator)
      return 'second'
    }
    this.forgetSignIn()
    return null
  }

  /**
   * The email's link, opened in the browser that asked for it (the web): signs in at once. Null
   * when this browser did not ask for that link, or it is over.
   */
  async claimSignIn(link: string): Promise<Account | 'second' | null> {
    const p = this.pendingSignIn
    if (!p) return null
    const r = await this.api.claimSignIn(p.request, link)
    if (r.state === 'second') {
      this.askSecondStep(r.passkey, r.authenticator)
      return 'second'
    }
    return r.state === 'done' ? this.signedInAs(r.token, r.account) : null
  }

  /**
   * The email's link, opened in a browser that did not ask for it (the web): the address it
   * signs in, to show before the person chooses to. Null when the link is over.
   */
  async signInLinkOwner(link: string): Promise<string | null> {
    const r = await this.api.signInLink(link)
    return r.state === 'ready' ? r.email : null
  }

  /**
   * Signs this browser in with the link alone, once the person chose to: the browser that opened
   * the link, not the one that asked. Null when the link is over. The second step goes with it:
   * the code typed, or `{ passkey: true }` to take it with one of the account's passkeys, which
   * asks the browser here (a press started it).
   */
  async enterWithLink(
    link: string,
    step?: string | { passkey: true } | { proven: true },
  ): Promise<Account | { left: number } | 'second' | null> {
    let given: SecondStep | undefined = typeof step === 'string' ? step : undefined
    if (typeof step === 'object') {
      // Fetched ahead where it could be, so the sheet opens in the press (Safari).
      let options = this.takeSecondOptions(`l:${link}`)
      if (!options) {
        const o = await this.secondPasskeyOptions({ link })
        if ('state' in o) return null
        options = o.options
      }
      given = { passkey: await this.passkeyRunner().get(options) }
    }
    const r = await this.api.enterWithLink(link, given)
    if (r.state === 'done') return this.signedInAs(r.token, r.account)
    // An account with two-step sign-in: the link is sent again with the second step.
    if (r.state === 'second') {
      this.state.secondPasskey = !!r.passkey
      this.state.secondAuthenticator = r.authenticator !== false
      return 'second'
    }
    return r.state === 'wrong' ? { left: r.left } : null
  }

  /** Two-step sign-in for this account, as Settings shows it. */
  twoStep() {
    return this.api.twoStep()
  }
  /** After a change to two-step sign-in: the account says whether it is on. */
  async refreshAccount() {
    const a = await this.api.me()
    this.state.account = a
    keep(ACCOUNT, a)
    return a
  }

  /**
   * Another window of this app signed in (the email's link opened in a new tab): this one takes
   * the same session. Null when there is none to take.
   */
  async adopt(): Promise<Account | null> {
    if (!this.signedIn) await this.restore()
    return this.state.account
  }

  private async awaitSignIn(
    request: string,
    signal: AbortSignal | undefined,
    every: number,
    first: number,
  ): Promise<Account | null> {
    let wait = first
    while (!signal?.aborted) {
      if (wait) await pause(wait, signal)
      wait = every
      if (signal?.aborted) break
      // Another window collected it meanwhile.
      if (this.signedIn) return this.state.account
      const r = await this.api.pollSignIn(request)
      if (r.state === 'done') return this.signedInAs(r.token, r.account)
      // The address is proven (the link was opened, a device approved, a provider finished):
      // the wait goes on, until the second step typed here ends it.
      if (r.state === 'second') this.askSecondStep(r.passkey, r.authenticator)
      if (r.state === 'expired') {
        keep(SIGN_IN, null)
        // Over, or collected by another window whose session is not written yet: look twice.
        if (await this.adopt()) return this.state.account
        await pause(every / 2, signal)
        return signal?.aborted ? null : this.adopt()
      }
    }
    return null
  }

  /** Asks once for a sign-in left pending: at launch, before the writer sees a sign-in form. */
  private async collectSignIn() {
    const p = this.pendingSignIn
    if (!p || this.state.offlineMode || !this.state.online) return
    const r = await this.api.pollSignIn(p.request).catch(() => null)
    if (r?.state === 'done') await this.signedInAs(r.token, r.account)
    // Back from a provider with the address proven: the second step is asked on this page.
    else if (r?.state === 'second') this.askSecondStep(r.passkey, r.authenticator)
    // A provider's page that gave the tab back without finishing will not finish later.
    else if (r && (r.state !== 'waiting' || p.here)) keep(SIGN_IN, null)
  }

  /**
   * The sign-in asked here waits for its second step: kept, so a reload asks for it again.
   * `passkey`: the account has a passkey, which this app may offer for it. `authenticator`
   * false: the account has no authenticator app, so the step is a passkey or a recovery code.
   */
  private askSecondStep(passkey?: boolean, authenticator?: boolean) {
    const p = this.pendingSignIn
    const app = authenticator !== false
    if (p && (!p.second || !!p.passkey !== !!passkey || (p.authenticator !== false) !== app))
      keep(SIGN_IN, {
        ...p,
        second: true,
        here: false,
        ...(passkey ? { passkey: true } : { passkey: undefined }),
        ...(app ? { authenticator: undefined } : { authenticator: false }),
      } satisfies PendingSignIn)
    this.state.secondStep = true
    this.state.secondPasskey = !!passkey
    this.state.secondAuthenticator = app
  }

  /**
   * The second step, given here: a code from the writer's authenticator app, a recovery code, or
   * an assertion by one of the account's passkeys. The account once signed in, the tries left
   * after a wrong one, or null when the sign-in is over and a new one has to be asked.
   */
  async signInSecondStep(step: SecondStep): Promise<Account | { left: number } | null> {
    const p = this.pendingSignIn
    if (!p) return null
    const r = await this.api.signInSecondStep(p.request, step)
    if (r.state === 'done') return this.signedInAs(r.token, r.account)
    if (r.state === 'wrong') return { left: r.left }
    this.forgetSignIn()
    return null
  }

  /**
   * The second step of the sign-in asked here, with one of the account's passkeys: the browser's
   * sheet, started by the writer's press. As `signInSecondStep`; a passkey that does not verify
   * counts as a wrong code.
   */
  async secondStepWithPasskey(): Promise<Account | { left: number } | null> {
    const p = this.pendingSignIn
    if (!p) return null
    // Fetched ahead (`prepareSecondPasskey`), the sheet opens in the press itself: Safari opens
    // none after a network wait. Without them, asked now, and the browser may still open it.
    let options = this.takeSecondOptions(`r:${p.request}`)
    if (!options) {
      const o = await this.secondPasskeyOptions({ request: p.request })
      if ('state' in o) {
        this.forgetSignIn()
        return null
      }
      options = o.options
    }
    const passkey = await this.passkeyRunner().get(options)
    return this.signInSecondStep({ passkey })
  }

  /**
   * The second step's passkey options, fetched before the press that uses them, for the sign-in
   * asked here or the email's link opened in this browser. Each fetch stores a new challenge on
   * the sign-in, replacing the one before, so only the latest fetch is kept, and one taken or
   * asked meanwhile makes an earlier one stale. Failures say nothing: the press asks again.
   */
  async prepareSecondPasskey(link?: string): Promise<void> {
    const p = this.pendingSignIn
    const from = link ? { link } : p ? { request: p.request } : null
    if (!from) return
    const key = 'link' in from ? `l:${from.link}` : `r:${from.request}`
    const round = ++this.secondRound
    try {
      const o = await this.secondPasskeyOptions(from)
      if (round === this.secondRound && 'options' in o)
        this.secondReady = { key, at: Date.now(), options: o.options }
    } catch {
      // The press asks again, and says what went wrong then.
    }
  }
  /** Options fetched ahead for this sign-in, still fresh, used once. */
  private takeSecondOptions(key: string): PasskeyRequestOptions | null {
    const ready = this.secondReady
    this.secondReady = null
    this.secondRound++
    return ready && ready.key === key && Date.now() - ready.at < SECOND_OPTIONS_FRESH
      ? ready.options
      : null
  }

  /**
   * The options for a passkey as the second step. `none` (409): the account no longer holds a
   * passkey (removed on another device meanwhile), so the passkey is no longer offered and the
   * code is what is left. The error is thrown on, for the screen to stay on the code.
   */
  private async secondPasskeyOptions(from: { request: string } | { link: string }) {
    try {
      return await this.api.secondStepPasskeyOptions(from)
    } catch (e) {
      if (e instanceof CloudError && e.status === 409 && e.code === 'none') {
        if ('request' in from) this.askSecondStep(false, this.state.secondAuthenticator)
        else this.state.secondPasskey = false
      }
      throw e
    }
  }

  // ------------------------------------------------------------------------------------- passkeys

  private providersAsked: Promise<SignInProviders> | null = null
  /**
   * The ways in Shiro Cloud can finish (`GET /v1/auth/providers`), asked once and kept. Null when
   * it cannot be asked now; a failed ask is asked again next time.
   */
  async providers(): Promise<SignInProviders | null> {
    const asked = (this.providersAsked ??= this.api.signInProviders())
    try {
      return await asked
    } catch {
      if (this.providersAsked === asked) this.providersAsked = null
      return null
    }
  }

  /**
   * Whether this app offers passkeys, kept in `state.passkeys`: the host handed it a way to
   * run them, Shiro Cloud names an RP ID, and this page may use it. A phone app also waits for
   * Shiro Cloud to say it takes that app's passkeys: until then every one would be refused. A host
   * that runs none asks Shiro Cloud nothing: the desktop app calls no Shiro host before the writer
   * signs in.
   */
  async checkPasskeys(): Promise<boolean> {
    const runner = this.o.passkeys
    if (!runner) return false
    const ways = await this.providers()
    const rpId = ways?.passkey
    const phone = passkeyAppOf(this.o.device)
    const taken = !phone || !!ways?.passkeyApps?.includes(phone)
    this.state.passkeys = rpId && taken && runner.usable(rpId) ? rpId : null
    return !!this.state.passkeys
  }

  private passkeyRunner(): PasskeyRunner {
    if (!this.o.passkeys) throw new Error('Passkeys are not available here')
    return this.o.passkeys
  }

  /** Whether the email field can offer passkeys in its autofill right now. */
  async passkeyAutofill(): Promise<boolean> {
    const runner = this.o.passkeys
    if (!this.state.passkeys || !runner?.autofill) return false
    return runner.autofillAvailable ? runner.autofillAvailable().catch(() => false) : true
  }

  /** Stops the passkey request waiting in the browser, if any (the autofill's). */
  cancelPasskey() {
    this.o.passkeys?.cancel?.()
  }

  /**
   * Signs in with a passkey alone, with no address first: never followed by a second step.
   * `autofill`: a request that waits in the email field's autofill until the writer picks one;
   * otherwise the browser's sheet, which a press started. `live()` says whether the autofill is
   * still wanted once Shiro Cloud's options are back. The account once signed in, `unknown`
   * when Shiro Cloud holds no such passkey, and null when the request was no longer wanted.
   * A passkey that does not verify throws `passkey` (400), and one whose sign counter went back
   * `passkey_cloned` (400). `accepted` loads the account's passkeys once signed in, or null when
   * it cannot: the provider then hears which of them Shiro Cloud still takes.
   */
  async signInWithPasskey(o: {
    locale: Account['locale']
    autofill?: boolean
    live?: () => boolean
    accepted?: () => Promise<PasskeyList | null>
  }): Promise<Account | 'unknown' | null> {
    const runner = this.passkeyRunner()
    const { options } = await this.api.passkeySignInOptions()
    if (o.live && !o.live()) return null
    let credential: PasskeyAssertion
    if (o.autofill) {
      if (!runner.autofill) return null
      credential = await runner.autofill(options)
    } else credential = await runner.get(options)
    const r = await this.api.signInWithPasskey(credential, this.o.device, o.locale)
    const rpId = this.state.passkeys
    if (r.state === 'unknown') {
      // Removed, or never added: the provider is told, so it stops offering this one.
      if (rpId) void runner.signal?.({ kind: 'unknown', rpId, credentialId: credential.id })
      return 'unknown'
    }
    const account = await this.signedInAs(r.token, r.account)
    // The provider shows the account as Shiro has it now. The handle is the passkey's own user id
    // (never the account id), and the address and name are the ones it was made with.
    const userId = credential.response.userHandle
    if (rpId && userId) {
      void runner.signal?.({
        kind: 'details',
        rpId,
        userId,
        name: account.email,
        displayName: account.name || account.email,
      })
      if (runner.signal && o.accepted) void this.signalAccepted(o.accepted, rpId, userId)
    }
    return account
  }

  /**
   * Tells the provider every passkey the account holds now, so it stops offering one removed
   * elsewhere. The list is told whole or not at all: one that could not be loaded, or a passkey
   * without its credential id (an older Shiro Cloud), would have the provider hide passkeys that
   * still work.
   */
  private async signalAccepted(
    load: () => Promise<PasskeyList | null>,
    rpId: string,
    userId: string,
  ) {
    const list = await load().catch(() => null)
    const ids = list?.passkeys.map((p) => p.credentialId)
    if (!ids || !ids.every((id): id is string => !!id)) return
    await this.o.passkeys?.signal?.({ kind: 'accepted', rpId, userId, credentialIds: ids })
  }

  /** The account's passkeys, and the proofs adding one accepts (Settings › Profile). */
  passkeys(): Promise<PasskeyList> {
    return this.api.passkeys()
  }

  /** Proves it is the writer with one of their passkeys: the assertion, to send as the proof. */
  async provePasskey(): Promise<PasskeyAssertion> {
    const runner = this.passkeyRunner()
    const { options } = await this.api.passkeyProofOptions()
    return runner.get(options)
  }

  /**
   * Adds a passkey: the proof (one of the account's passkeys, the authenticator's code, or
   * the code emailed by `api.sendPasskeyCode`), then the options to make one, then the browser,
   * then Shiro Cloud, which emails the account before it keeps it. `hold` keeps the options once
   * the proof was taken: a sheet the writer closed is opened again with them, without a second
   * proof, for as long as they last.
   */
  async addPasskey(
    proof: PasskeyProofGiven | { passkey: true },
    hold: { options?: PasskeyCreationOptions } = {},
  ): Promise<PasskeyInfo> {
    const runner = this.passkeyRunner()
    if (!hold.options) await this.passkeyAddOptions(proof, hold)
    const made = await runner.create(hold.options!)
    let info: PasskeyInfo
    try {
      info = await this.api.addPasskey(made)
    } catch (e) {
      // Options that were used, or replaced, or spent on an email that could not go: the proof
      // has to be given again, so they are not offered for another press.
      if (
        e instanceof CloudError &&
        ((e.status === 400 && e.code === 'passkey') || (e.status === 503 && e.code === 'mail'))
      )
        hold.options = undefined
      throw e
    }
    hold.options = undefined
    // The account counts its passkeys: two-step's hint and the sign-in's second step read it.
    await this.refreshAccount().catch(() => undefined)
    return info
  }

  /**
   * Takes the proof and holds the options that make the passkey, without opening the browser's
   * sheet: that waits for a press of its own. A sheet asked for after the proof went over the
   * network has no press behind it, and Safari refuses it, or leaves it waiting unseen.
   */
  async passkeyAddOptions(
    proof: PasskeyProofGiven | { passkey: true },
    hold: { options?: PasskeyCreationOptions },
  ): Promise<void> {
    this.passkeyRunner()
    const given: PasskeyProofGiven =
      proof.passkey === true ? { passkey: await this.provePasskey() } : (proof as PasskeyProofGiven)
    // Kept raw: a screen holds them in its state, and the browser is handed plain objects.
    hold.options = markRaw((await this.api.passkeyCreationOptions(given)).options)
  }

  renamePasskey(id: string, name: string): Promise<PasskeyInfo> {
    return this.api.renamePasskey(id, name)
  }

  /**
   * Removes a passkey. The devices it signed in stay signed in. With its credential id (which an
   * older Shiro Cloud does not send), the provider is told, so it stops offering it.
   */
  async removePasskey(id: string, credentialId?: string) {
    await this.api.removePasskey(id)
    const rpId = this.state.passkeys
    if (rpId && credentialId)
      void this.o.passkeys?.signal?.({ kind: 'unknown', rpId, credentialId })
    await this.refreshAccount().catch(() => undefined)
  }

  // ------------------------------------------------------------------------------ passkey handoff

  /** The handoff waiting for its answer, if any: a new one, or `cancelHandoff`, stops it. */
  private handoffWaiting: AbortController | null = null

  /**
   * Whether this app hands passkeys to the system browser: its host runs none itself and passed
   * a way to hand one over. Known without asking Shiro Cloud anything, so the desktop app shows
   * the button and calls no Shiro host before the writer presses it.
   */
  get passkeyHandoff(): boolean {
    return !this.o.passkeys && !!this.o.passkeyHandoff
  }

  /** Stops the handoff waiting for its answer, if any: the panel went, or another way in was taken. */
  cancelHandoff() {
    this.handoffWaiting?.abort()
    this.handoffWaiting = null
  }

  /**
   * Signs in with a passkey run in the system browser, on the web app's own page. The account
   * once signed in, `expired` when the handoff was over before it was finished, and null when no
   * answer came: cancelled, replaced by another, or 5 minutes gone. Shiro Cloud's refusals are
   * thrown: `not_set_up` (503) where it takes no passkeys, `handoff` (400) when the code or the
   * verifier was not the right one.
   */
  async signInByHandoff(signal?: AbortSignal): Promise<Account | 'expired' | null> {
    const r = await this.handoff({ for: 'sign-in' }, signal)
    if (!r) return null
    return r.state === 'done' ? this.signedInAs(r.token, r.account) : 'expired'
  }

  /**
   * The second step of the sign-in asked here, with a passkey run in the system browser. As
   * `signInByHandoff`; `expired` when the sign-in no longer waits, which is then forgotten.
   */
  async secondStepByHandoff(signal?: AbortSignal): Promise<Account | 'expired' | null> {
    const p = this.pendingSignIn
    if (!p) return 'expired'
    const r = await this.handoff({ for: 'second', request: p.request }, signal)
    if (!r) return null
    if (r.state === 'done') return this.signedInAs(r.token, r.account)
    this.forgetSignIn()
    return 'expired'
  }

  /**
   * One handoff: the verifier and its challenge, the way back made ready by the host, the page
   * opened, the answer awaited, then the code and the verifier traded for the session. A second
   * handoff stops the one waiting. Null when no answer came for this one.
   */
  private async handoff(
    asked: { for: 'sign-in' } | { for: 'second'; request: string },
    signal?: AbortSignal,
  ): Promise<PasskeyHandoffFinish | null> {
    const host = this.passkeyHandoff ? this.o.passkeyHandoff : undefined
    if (!host) throw new Error('Passkeys are not handed off here')
    this.handoffWaiting?.abort()
    const mine = new AbortController()
    this.handoffWaiting = mine
    const stop = () => mine.abort()
    signal?.addEventListener('abort', stop)
    if (signal?.aborted) stop()
    let way: Awaited<ReturnType<PasskeyHandoffHost['start']>> | null = null
    try {
      const { verifier, challenge } = await handoffPair()
      way = await host.start()
      if (mine.signal.aborted) return null
      const h = await this.api.startPasskeyHandoff({
        device: this.o.device,
        challenge,
        for: asked.for,
        ...(asked.for === 'second' ? { request: asked.request } : {}),
        back: way.back,
      })
      if ('state' in h) return { state: 'expired' }
      if (mine.signal.aborted) return null
      way.open(h.url)
      const answer = await answered(way.result, h.id, mine.signal, HANDOFF_MS)
      if (!answer) return null
      // The code is spent once sent: whatever was pressed meanwhile, the session it makes is taken.
      return await this.api.finishPasskeyHandoff(h.id, answer.code, verifier)
    } finally {
      signal?.removeEventListener('abort', stop)
      way?.cancel?.()
      if (this.handoffWaiting === mine) this.handoffWaiting = null
    }
  }

  /**
   * The web app's page for a handoff (`#/passkey/<id>`): what it asks for, and the app that
   * asked. Reading it changes nothing, and signs nobody in.
   */
  handoffOptions(id: string): Promise<PasskeyHandoffOptions> {
    return this.api.passkeyHandoffOptions(id)
  }

  /**
   * The page runs the passkey with this browser's sheet (a press started it) and sends it for the
   * handoff: the one-time code and where it goes back. Nobody is signed in here, and who is signed
   * in to this browser does not change. A passkey Shiro Cloud does not know is told to the
   * provider, as at a sign-in.
   */
  async assertHandoff(id: string, options: PasskeyRequestOptions): Promise<PasskeyHandoffAssert> {
    const runner = this.passkeyRunner()
    const credential = await runner.get(options)
    const r = await this.api.assertPasskeyHandoff(id, credential)
    const rpId = this.state.passkeys
    if (r.state === 'unknown' && rpId)
      void runner.signal?.({ kind: 'unknown', rpId, credentialId: credential.id })
    return r
  }

  /**
   * Turns two-step sign-in off, or makes new recovery codes, with a code or with one of the
   * account's passkeys: `{ passkey: true }` asks the browser for it here.
   */
  async turnOffTwoStep(step: string | { passkey: true } | { proven: true }) {
    await this.api.turnOffTwoStep(await this.stepOf(step))
  }
  async renewRecoveryCodes(step: string | { passkey: true } | { proven: true }) {
    return (await this.api.renewRecoveryCodes(await this.stepOf(step))).codes
  }
  private async stepOf(step: string | { passkey: true } | { proven: true }): Promise<SecondStep> {
    if (typeof step === 'string' || 'proven' in step) return step
    return { passkey: await this.provePasskey() }
  }

  /**
   * Turns two-step sign-in on: with a code from the authenticator app set up by `setUpTwoStep`,
   * or with one of the account's passkeys alone (`{ passkey: true }`, the browser asked here),
   * where Shiro Cloud allows it. The recovery codes, to show once.
   */
  async turnOnTwoStep(step: string | { passkey: true } | { proven: true }) {
    return (await this.api.turnOnTwoStep(await this.stepOf(step))).codes
  }
  /**
   * Starts setting up the authenticator app. An account on with passkeys alone gives its second
   * step first: a recovery code, or `{ passkey: true }`.
   */
  async setUpTwoStep(step?: string | { passkey: true } | { proven: true }) {
    return this.api.setUpTwoStep(step === undefined ? undefined : await this.stepOf(step))
  }
  /** Removes the authenticator app; two-step sign-in stays on with the account's passkeys. */
  async removeAuthenticator(step: string | { passkey: true } | { proven: true }) {
    await this.api.removeAuthenticator(await this.stepOf(step))
  }

  /** For writers who chose a password, and the review accounts the app directories use. */
  async signInWithPassword(
    email: string,
    password: string,
    signal?: AbortSignal,
  ): Promise<Account> {
    const r = await this.api.signInWithPassword(email, password, this.o.device, { signal })
    return this.signedInAs(r.token, r.account)
  }

  /**
   * Creates an account with a password and signs in here at once: nothing waits for an email.
   * The account says `unconfirmed` until the code Shiro emails is typed (`confirmEmail`).
   */
  async signUp(
    email: string,
    password: string,
    o: { newsletter?: boolean; locale: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' },
    signal?: AbortSignal,
  ): Promise<Account> {
    const r = await this.api.signUp(
      {
        email,
        password,
        newsletter: o.newsletter ?? false,
        locale: o.locale,
        device: this.o.device,
      },
      signal,
    )
    return this.signedInAs(r.token, r.account)
  }

  /**
   * The code from the confirmation email, typed here: the account once confirmed, the tries left
   * after a wrong code, or null when the code is over and a new one has to be sent.
   */
  async confirmEmail(code: string): Promise<Account | { left: number } | null> {
    const r = await this.api.confirmEmail(code)
    if (r.state === 'wrong') return { left: r.left }
    if (r.state !== 'done') return null
    this.state.account = r.account
    keep(ACCOUNT, r.account)
    return r.account
  }

  /** Changes the address of an account not confirmed yet; the code goes to the new one. */
  async changeEmail(email: string): Promise<Account> {
    const account = await this.api.changeEmail(email)
    this.state.account = account
    keep(ACCOUNT, account)
    return account
  }

  /**
   * Sets or changes the password; `current` once the account has one. A first password may take
   * a fresh proof (`api.setPassword`): `{ passkey: true }` asks the browser for one here.
   */
  async setPassword(
    password: string,
    current?: string,
    proof?: PasskeyProofGiven | { passkey: true },
  ): Promise<Account> {
    const given: PasskeyProofGiven | undefined =
      proof?.passkey === true
        ? { passkey: await this.provePasskey() }
        : (proof as PasskeyProofGiven)
    const account = await this.api.setPassword(password, current, given)
    this.state.account = account
    keep(ACCOUNT, account)
    return account
  }

  private async signedInAs(token: string, account: Account) {
    keep(SIGN_IN, null)
    this.state.secondStep = false
    this.state.secondPasskey = false
    this.state.secondAuthenticator = true
    this._token = token
    await this.o.secrets?.set(TOKEN, token)
    this.state.account = account
    keep(ACCOUNT, account)
    await this.e2e.restore(account.id)
    return account
  }

  /** Sends what waits to upload now, rather than at the next quiet moment (before a reload). */
  sendNow() {
    for (const p of this.opened.values()) {
      p.provider?.flushPendingUpdates?.()
      p.mine?.provider?.flushPendingUpdates?.()
    }
    this.personal?.provider?.flushPendingUpdates?.()
  }

  /** Changes waiting to upload, across open cloud projects. */
  get waiting() {
    let n = 0
    for (const p of this.opened.values()) n += (p.provider?.unsyncedChanges ?? 0) + p.blobs.waiting
    if (this.personal)
      n += (this.personal.provider?.unsyncedChanges ?? 0) + this.personal.blobs.waiting
    return n
  }

  /** Changes waiting to upload that no device copy holds either: lost if the app closes now. */
  get unkept() {
    let n = 0
    for (const p of this.opened.values()) {
      if (!p.local) n += p.provider?.unsyncedChanges ?? 0
      if (p.mine && !p.mine.local) n += p.mine.provider?.unsyncedChanges ?? 0
      n += p.blobs.unkept
    }
    if (this.personal) {
      if (!this.personal.local) n += this.personal.provider?.unsyncedChanges ?? 0
      n += this.personal.blobs.unkept
    }
    return n
  }

  /**
   * Whether this device may hold changes the server does not have: some wait to upload, or a
   * project is open without a live, synced connection (offline, Offline mode, still connecting),
   * so what it changed meanwhile is not known to be uploaded.
   */
  get unconfirmed(): boolean {
    if (this.waiting) return true
    for (const p of this.opened.values()) {
      if (!p.provider || !p.provider.isSynced || p.provider.unsyncedChanges) return true
      if (p.mine && (!p.mine.provider || !p.mine.provider.isSynced)) return true
    }
    return false
  }

  /**
   * Signs out at once. Copies that may hold changes the server lacks stay on this device, under
   * this account, and go up at the next sign-in here, so there is nothing to wait for. Only
   * changes that no device copy holds either (`unkept`) would be lost: then it says 'waiting'
   * unless forced.
   */
  async signOut(force = false): Promise<'done' | 'waiting'> {
    if (this.unkept > 0 && !force) return 'waiting'
    if (this.reachable) await this.api.signOut().catch(() => undefined)
    // The key of encrypted books leaves with the session, and their copies with it.
    await this.lockE2E(true)
    for (const [id, p] of this.opened) {
      // Changes not sent yet stay on this device, under this account, and go up when it signs
      // in here again: signing out never throws away the only copy (never lose a file).
      // No live connection (Offline mode, offline, still connecting) counts as not sent: what
      // changed meanwhile is not known to be on the server.
      const unsent =
        p.blobs.waiting > 0 ||
        !p.provider ||
        !p.provider.isSynced ||
        p.provider.unsyncedChanges > 0 ||
        (!!p.mine &&
          (!p.mine.provider || !p.mine.provider.isSynced || p.mine.provider.unsyncedChanges > 0))
      p.presence?.stop()
      p.stop?.()
      p.provider?.destroy()
      p.mine?.provider?.destroy()
      p.unfollow?.()
      if (!unsent) {
        await p.local?.clearData().catch(() => undefined)
        await p.blobs.discard()
        this.dropBook(id)
      }
      this.opened.delete(id)
    }
    if (this.personal && !this.personal.blobs.waiting) await this.personal.blobs.discard()
    this.closeInbox(true)
    await this.forget()
    return 'done'
  }

  private async forget() {
    this._token = null
    await this.o.secrets?.remove(TOKEN)
    this.state.account = null
    this.state.sync = null
    this.state.peers = []
    this.state.agents = null
    keep(ACCOUNT, null)
    keep(PROJECTS, null)
    this.known.clear()
    this.sealed.clear()
    this.cards.clear()
    this.state.locked = false
    await this.e2e.restore(null)
  }

  setOfflineMode(on: boolean) {
    this.state.offlineMode = on
    keep(OFFLINE, on)
    // Drop live connections; projects keep working on their device copies.
    for (const p of this.opened.values()) {
      if (on) {
        p.presence?.stop()
        p.presence = null
        p.provider?.destroy()
        p.provider = null
      }
    }
    if (on) {
      this.state.peers = []
      this.state.agents = null
    }
    if (on && this.state.sync) this.state.sync = { ...this.state.sync, status: 'offline' }
    if (!on) this.connectOpened()
  }

  /**
   * Connects the open projects that have no connection: opened without a network, or open while
   * Offline mode was on. What was written meanwhile is in the device copy and goes up now.
   */
  private connectOpened() {
    if (!this.reachable) return
    const me = this.state.account?.id
    for (const [id, p] of this.opened) {
      if (!p.provider) {
        p.provider = this.providerFor(id, p.doc)
        p.presence?.stop()
        p.presence = this.presenceFor(id, p.provider)
      }
      if (me && p.mine && !p.mine.provider)
        p.mine.provider = this.providerFor(id, p.mine.doc, privateDocName(id, me))
      this.showSync(id)
      this.showPeers(id)
    }
  }

  async updateAccount(patch: {
    name?: string
    newsletter?: boolean
    improve?: boolean
    improveTerms?: number
    locale?: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    shortcuts?: Record<string, string | null>
    editor?: Record<string, string | number | boolean>
    rhythm?: Record<string, string | number | boolean>
    aiSetups?: AccountAiSetups
    penNames?: PenName[]
    shelf?: Shelf
    photo?: PenNamePhoto | null
    onboarding?: Record<string, string | number | boolean>
    whatsNewSeen?: string
    freeAiSaid?: true
    refillSaid?: string
    creditsMail?: boolean
  }) {
    const a = await this.api.updateMe(patch)
    this.state.account = a
    keep(ACCOUNT, a)
    return a
  }

  /** Deletes the account (see CloudApi.deleteAccount), then forgets it here like a sign-out. */
  async deleteAccount(confirm: string, shared: SharedProjectChoices = {}): Promise<string> {
    const { deleteAt } = await this.api.deleteAccount(confirm, shared)
    await this.signOut(true)
    return deleteAt
  }

  devices(): Promise<Device[]> {
    return this.api.devices()
  }
  signOutDevice(id: string) {
    return this.api.signOutDevice(id)
  }

  isCloud(id: string) {
    return this.known.has(id)
  }

  /**
   * Tells Shiro Cloud a compile of a cloud project finished, for the writer's `compile.finished`
   * webhooks. An encrypted book says nothing: it has no webhooks, and the file's name holds its
   * title.
   */
  async compiled(id: string, c: CompileFinished) {
    if (!this.signedIn || !this.isCloud(id) || this.isE2E(id)) return
    await this.api.compiled(id, c)
  }

  /**
   * How a readable cloud book asks Shiro Cloud for files it no longer holds, by their paths
   * (core restore-images). Null for an encrypted book: its paths are part of the book, and
   * Shiro Cloud knows its files by ids only its devices can make.
   */
  lostFiles(id: string): RestoreFiles | null {
    if (!this.isCloud(id) || this.isE2E(id)) return null
    return {
      resolve: (paths) => this.api.resolveFiles(id, paths),
      keep: (hashes) => this.api.keepFiles(id, hashes),
    }
  }

  /** A web page for a clip, fetched by Shiro Cloud. Needs sign-in. */
  getPage(url: string) {
    if (!this.reachable) throw new Error('sign-in')
    return this.api.getPage(url)
  }

  /** Keeps what Home's card says of a cloud Carnet open here: its pages, the page last open. */
  noteCarnet(id: string, pages: number, lastPage?: { id: string; name: string }) {
    const all = load<Record<string, CarnetSeen>>(CARNETS) ?? {}
    const was = all[id]
    const last = lastPage ?? was?.lastPage
    if (
      was &&
      was.pages === pages &&
      was.lastPage?.id === last?.id &&
      was.lastPage?.name === last?.name
    )
      return
    all[id] = { pages, ...(last ? { lastPage: last } : {}) }
    keep(CARNETS, all)
  }

  /** Cloud projects, from the server when reachable, else as last seen. */
  async projects(): Promise<ProjectSummary[]> {
    // While the keychain is locked the last list stays, as in Offline mode.
    if (!this._token && !this.state.locked) return []
    let list = load<CloudProject[]>(PROJECTS) ?? []
    if (this.reachable) {
      try {
        list = await this.api.projects()
        keep(PROJECTS, list)
      } catch {
        // Offline or the server is away: the last list will do.
      }
    }
    this.known = new Set(list.map((p) => p.id))
    void this.seedDevice(this.known)
    // A Carnet's pages and its page last open, as this device last saw them.
    const carnets = load<Record<string, CarnetSeen>>(CARNETS) ?? {}
    const seen = (id: string) => {
      const c = carnets[id]
      return c && typeof c.pages === 'number'
        ? { pages: c.pages, ...(c.lastPage ? { lastPage: c.lastPage } : {}) }
        : {}
    }
    this.pin(list.filter((p) => p.e2e).map((p) => p.id))
    // A book this device knows as encrypted stays one here, whatever its row says now.
    this.sealed = new Set(list.filter((p) => p.e2e || this.pinned.has(p.id)).map((p) => p.id))
    this.state.listed++
    // A series is the shared World of its books, not a book (docs/series/cloud.md): Home shows
    // its books, each at its place.
    const series = new Map(list.filter((p) => p.kind === 'series').map((p) => [p.id, p]))
    const total = (sid: string) => list.filter((p) => p.series?.id === sid).length
    const position = (p: CloudProject) => {
      const s = p.series ? series.get(p.series.id) : undefined
      return s && p.series
        ? { series: { name: s.title, index: p.series.index, total: total(s.id) } }
        : {}
    }
    return Promise.all(
      list
        .filter((p) => p.kind !== 'series')
        .map(async (p): Promise<ProjectSummary> => {
          // An encrypted book: Shiro Cloud holds a placeholder, and the book's card says the rest
          // to a device that is unlocked.
          const sealed = this.sealed.has(p.id)
          const card = sealed ? await this.cardOf(p) : null
          // A book open on this device names itself: Shiro Cloud learns a new title only once the
          // document is stored (or the card written), well after Home lists it again.
          const live = !sealed || this.e2e.state.unlocked ? this.liveTitle(p.id) : null
          if (sealed)
            return {
              id: p.id,
              title: live ?? card?.title ?? E2E_TITLE,
              type: (card?.type as ProjectType | undefined) ?? p.type,
              language: card?.language ?? p.language,
              storage: 'cloud',
              words: card?.words ?? 0,
              updatedAt: p.updatedAt,
              e2e: true,
              ...(this.e2e.state.unlocked ? {} : { locked: true }),
              ...(card?.penName ? { penName: card.penName } : {}),
              ...(p.origin === 'sample' ? { sample: true as const } : {}),
              ...settingUpLine(p.id),
              ...(this.e2e.state.unlocked ? seen(p.id) : {}),
            }
          return {
            id: p.id,
            title: live ?? p.title,
            type: p.type,
            language: p.language,
            storage: 'cloud',
            words: p.words,
            updatedAt: p.updatedAt,
            ...(p.penName ? { penName: p.penName } : {}),
            ...coverOf(this.liveCover(p.id), p.cover),
            ...position(p),
            ...(p.role && p.role !== 'owner'
              ? { sharedBy: p.owner?.name || p.owner?.email || '', role: p.role }
              : {}),
            ...(p.origin === 'sample' ? { sample: true as const } : {}),
            ...settingUpLine(p.id),
            ...(p.type === 'carnet' ? seen(p.id) : {}),
          }
        }),
    )
  }

  /**
   * Whether a cloud project is an end-to-end encrypted book: Shiro Cloud lists it as one, or
   * this device has known it as one.
   */
  isE2E(id: string) {
    void this.state.listed
    return this.sealed.has(id) || this.pinned.has(id)
  }

  /** Notes books as encrypted on this device, for good. */
  private pin(ids: Iterable<string>) {
    const before = this.pinned.size
    for (const id of ids) this.pinned.add(id)
    if (this.pinned.size !== before) keep(E2E_KNOWN, [...this.pinned])
  }

  /**
   * The keys of an encrypted book, before anything of it is read or sent. A book this device
   * knows as encrypted whose row no longer says so, or holds no key, is not opened
   * (E2EDowngradedError): its copy here would be sent readable.
   */
  private async keysOf(id: string): Promise<BookKeys | null> {
    const me = this.state.account?.id
    // Also what this device kept of the book's sync, which is stored beside its copy.
    if (!this.isE2E(id) && me && (await hasE2ESync(`${me}/${id}`))) this.pin([id])
    if (!this.isE2E(id)) return null
    const row = this.row(id)
    if (!row?.e2e || !row.key) {
      this.state.downgraded = { id, at: Date.now() }
      throw new E2EDowngradedError()
    }
    const keys = await this.e2e.bookKeys(row)
    // Another book's key and card, answered for this one (EE-22): its card says so. A card that
    // does not open at all is no proof of anything (a device may be writing it); one that opens
    // and names another book is.
    if (row.card)
      try {
        await openCard(keys, row.card, id)
      } catch (e) {
        if (e instanceof E2ECardMismatchError) {
          this.state.mismatched = { id, at: Date.now() }
          throw e
        }
      }
    return keys
  }

  private row(id: string): CloudProject | undefined {
    return (load<CloudProject[]>(PROJECTS) ?? []).find((x) => x.id === id)
  }

  /** An encrypted book's card, opened; null on a locked device, or when there is none to read. */
  private async cardOf(p: CloudProject): Promise<BookCard | null> {
    if (!p.card || !p.key || !this.e2e.state.unlocked) return null
    const hit = this.cards.get(p.id)
    if (hit?.sealed === p.card) return hit.card
    try {
      const card = await openCard(await this.e2e.bookKeys(p), p.card, p.id)
      this.cards.set(p.id, { sealed: p.card, card })
      // A card from before cards named their book is written again, naming it (EE-22).
      if (card.project === undefined) void this.saveCard(p.id, {}, true).catch(() => undefined)
      return card
    } catch {
      return null
    }
  }

  /** Writes what changed of an encrypted book's card, for the writer's other devices' lists. */
  private async saveCard(id: string, patch: Partial<BookCard>, always = false) {
    const list = load<CloudProject[]>(PROJECTS) ?? []
    const p = list.find((x) => x.id === id)
    if (!p?.e2e || !this.e2e.state.unlocked) return
    const was: BookCard = (await this.cardOf(p)) ?? { title: E2E_TITLE }
    const old: BookCard = { ...was, project: id }
    const next: BookCard = { ...old, ...patch, project: id }
    if (!always && JSON.stringify(next) === JSON.stringify(old)) return
    const sealed = await sealCard(await this.e2e.bookKeys(p), next, id)
    this.cards.set(id, { sealed, card: next })
    keep(
      PROJECTS,
      (load<CloudProject[]>(PROJECTS) ?? []).map((x) => (x.id === id ? { ...x, card: sealed } : x)),
    )
    if (this.reachable) await this.api.updateProject(id, { card: sealed })
  }

  /** The title in a book's document while it is open on this device; null when it is not. */
  private liveTitle(id: string): string | null {
    const open = this.opened.get(id)
    const meta = open && textsOf(open.doc).get('.shiro/project.json')
    if (!meta) return null
    try {
      const { title } = JSON.parse(meta.toString()) as { title?: unknown }
      return typeof title === 'string' && title ? title : null
    } catch {
      return null
    }
  }

  /**
   * The cover's SHA-256 in a book's document while it is open on this device: '' for none, null
   * when it is not open (or its project file is half written). Shiro Cloud learns a new cover only
   * once the document is stored.
   */
  private liveCover(id: string): string | null {
    const open = this.opened.get(id)
    const meta = open && textsOf(open.doc).get('.shiro/project.json')
    if (!meta || !open) return null
    try {
      const { publish } = JSON.parse(meta.toString()) as { publish?: { cover?: unknown } }
      const path = publish?.cover
      if (typeof path !== 'string' || !path) return ''
      return projectMaps(open.doc).blobs.get(path)?.hash ?? ''
    } catch {
      return null
    }
  }

  /**
   * A cloud book's cover file, for Home: from the book's own files when it is open here (a cover
   * not uploaded yet included), else from Shiro Cloud, kept for the session.
   */
  async coverBytes(id: string, hash: string): Promise<Uint8Array> {
    const open = this.opened.get(id)
    if (open) return open.blobs.get(hash)
    const key = `${id}/${hash}`
    let got = this.covers.get(key)
    if (!got) {
      got = this.api.getBlob(id, hash)
      this.covers.set(key, got)
      got.catch(() => this.covers.delete(key))
    }
    return got
  }

  /** The card as the open book says it now: its title, kind, language and words. */
  private async refreshCard(id: string) {
    const open = this.opened.get(id)
    if (!open?.e2e) return
    const meta = textsOf(open.doc).get('.shiro/project.json')
    if (!meta) return
    let project: { title?: unknown; language?: unknown }
    try {
      project = JSON.parse(meta.toString()) as typeof project
    } catch {
      // Half written: the next change reads it again.
      return
    }
    await this.saveCard(id, {
      ...(typeof project.title === 'string' ? { title: project.title } : {}),
      type: typeOf(project as Parameters<typeof typeOf>[0]),
      ...(isLanguage(project.language) ? { language: project.language } : {}),
      words: manuscriptWords(open.doc),
    }).catch(() => undefined)
  }

  // ---------------------------------------------------------------- series (docs/series/cloud.md)

  /** A cloud book's series, as last listed: its project id and the book's place. */
  seriesOf(id: string): { id: string; title: string; index: number } | null {
    void this.state.listed
    const list = load<CloudProject[]>(PROJECTS) ?? []
    const p = list.find((x) => x.id === id)
    const s = p?.series ? list.find((x) => x.id === p.series!.id) : undefined
    return p?.series && s ? { id: s.id, title: s.title, index: p.series.index } : null
  }

  /** The books of a cloud series this device knows, in their order. */
  seriesBooks(seriesId: string): CloudProject[] {
    void this.state.listed
    return (load<CloudProject[]>(PROJECTS) ?? [])
      .filter((p) => p.series?.id === seriesId)
      .sort((a, b) => a.series!.index - b.series!.index)
  }

  /** Makes a series' own document: the shared World of the books that join it. */
  async createSeries(p: {
    title: string
    type: CloudProject['type']
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
  }) {
    if (!this.reachable) throw new Error('offline')
    const made = await this.api.createProject({ ...p, kind: 'series' })
    this.known.add(made.id)
    keep(PROJECTS, [...(load<CloudProject[]>(PROJECTS) ?? []), made])
    this.state.listed++
    return made.id
  }

  /** Puts a cloud book in a series at a place (the end when none is given), or out of it. */
  async setSeries(id: string, series: { id: string; index?: number } | null) {
    if (!this.reachable) throw new Error('offline')
    const made = await this.api.updateProject(id, {
      series: series ? { id: series.id, ...(series.index ? { index: series.index } : {}) } : null,
    })
    keep(
      PROJECTS,
      (load<CloudProject[]>(PROJECTS) ?? []).map((x) => (x.id === id ? made : x)),
    )
    this.state.listed++
    return made
  }

  /** Tells Shiro Cloud a book's pen name, so every device can list a pen name's books. */
  async setPenName(id: string, penName: string | null) {
    const list = load<CloudProject[]>(PROJECTS) ?? []
    const p = list.find((x) => x.id === id)
    if (!p || (p.role !== undefined && p.role !== 'owner')) return
    // An encrypted book's pen name is in its card: Shiro Cloud never learns it.
    if (p.e2e || this.isE2E(id))
      return void (await this.saveCard(id, { penName }).catch(() => undefined))
    if ((p.penName ?? null) === penName) return
    keep(
      PROJECTS,
      list.map((x) => (x.id === id ? { ...x, penName } : x)),
    )
    if (this.reachable) await this.api.updateProject(id, { penName }).catch(() => undefined)
  }

  /** The writer's place in a cloud project, as last listed. */
  role(id: string): ProjectRole | null {
    return this.access(id)?.role ?? null
  }

  /** The writer's role in a cloud project, for the book and per chapter, as last listed. */
  access(id: string): ProjectAccess | null {
    void this.state.listed
    if (!this.known.has(id)) return null
    const p = (load<CloudProject[]>(PROJECTS) ?? []).find((x) => x.id === id)
    const a = this.state.account
    // The name the writer's readings carry (`writer:<name>`), as the server works it out.
    const name = a ? a.name || a.email.split('@')[0] : undefined
    return {
      role: p?.role ?? 'owner',
      ...(p?.chapters ? { chapters: p.chapters } : {}),
      ...(name ? { name } : {}),
      // An editor suggests on any page of a Carnet (docs/specs/2026-12-06-carnet.md).
      ...(p?.type === 'carnet' ? { carnet: true } : {}),
    }
  }

  /**
   * Calls back with the files another device or writer changed in an open cloud project (the
   * change bus, docs/analysis section 10.1); `typed` were changed by live typing.
   */
  watch(id: string, cb: (c: { paths: string[]; typed: string[] }) => void): () => void {
    const open = this.opened.get(id)
    return open ? open.fs.watchAll(cb) : () => {}
  }

  async create(p: {
    title: string
    type: CloudProject['type']
    language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
    origin?: ProjectOrigin
    /** An end-to-end encrypted book: this device must be unlocked (E2ELockedError). */
    e2e?: boolean
  }) {
    if (!this.reachable) throw new Error('offline')
    let made: CloudProject
    if (p.e2e) {
      // The book's key is made here and wrapped by the account key; the title, kind and
      // language go in its card, encrypted. Shiro Cloud gets a placeholder for each.
      const { keys, wrapped, keyId } = await this.e2e.newBook()
      const card: BookCard = { title: p.title, type: p.type, language: p.language, words: 0 }
      made = await this.api.createProject({
        title: E2E_TITLE,
        // A Carnet says so on its row (docs/specs/2026-12-06-carnet.md): Shiro Cloud keeps it
        // from apps that would read it as a novel. A book's kind stays in its card.
        type: p.type === 'carnet' ? 'carnet' : 'novel',
        language: 'en',
        e2e: true,
        key: e2eB64(wrapped),
        // A first card names no book: Shiro Cloud gives the id. It says nothing either.
        card: await sealCard(keys, { title: E2E_TITLE }),
        keyId,
      })
      // The card, now that it can name its book (EE-22).
      const sealed = await sealCard(keys, card, made.id)
      await this.api.updateProject(made.id, { card: sealed })
      // The row is kept as this device made it: the answer is not what says it is encrypted.
      made = { ...made, e2e: true, key: e2eB64(wrapped), card: sealed }
      this.sealed.add(made.id)
      this.pin([made.id])
      this.cards.set(made.id, { sealed, card })
    } else {
      made = await this.api.createProject({
        title: p.title,
        type: p.type,
        language: p.language,
        ...(p.origin ? { origin: p.origin } : {}),
      })
    }
    this.known.add(made.id)
    keep(PROJECTS, [...(load<CloudProject[]>(PROJECTS) ?? []), made])
    this.state.listed++
    return made.id
  }

  private providerFor(id: string, doc: Y.Doc, name = id): SyncProvider {
    const book = this.opened.get(id)?.e2e
    if (book) return this.e2eProviderFor(id, book, doc, name)
    const make =
      this.o.provider ??
      ((o) =>
        new HocuspocusProvider({
          url: o.url,
          name: o.name,
          document: o.document,
          token: o.token,
          flushDelay: QUIET_FLUSH_MS,
          // The socket's own options, which the provider hands to it as they come: this
          // device's wait before it reconnects (`retryDelay`). `minDelay` goes with it, since
          // the socket refuses to connect at all with a delay under its minimum (1 s by default).
          delay: retryDelay(),
          minDelay: RETRY_MIN_MS,
        } as ConstructorParameters<typeof HocuspocusProvider>[0]) as unknown as SyncProvider)
    const p = make({
      // Which app this is, for the minimum version Shiro Cloud holds it to.
      url: withClient(this.o.sync ?? DEFAULT_SYNC),
      name,
      document: doc,
      token: () => this._token ?? '',
    })
    const update = () => {
      this.showSync(id, p)
      this.sentCheck(id)
    }
    p.on('synced', update)
    p.on('unsyncedChanges', update)
    p.on('status', (e) => {
      update()
      if ((e as { status?: unknown })?.status === 'disconnected') this.suspect()
    })
    p.on('stateless', (e) => this.heard(id, (e as { payload?: unknown })?.payload))
    p.on('authenticationFailed', () => void this.checkSession())
    return p
  }

  /**
   * An encrypted book's connection: the relay beside sync (core E2EProvider). Changes are
   * encrypted here before they leave; the book's own document also carries its restore points.
   */
  private e2eProviderFor(id: string, book: E2EBook, doc: Y.Doc, name: string): SyncProvider {
    const me = this.state.account?.id ?? 'guest'
    const persist = this.o.persist ?? typeof indexedDB !== 'undefined'
    const main = name === id
    const p = new E2EProvider({
      url: withClient(this.o.sync ?? DEFAULT_SYNC),
      name,
      document: doc,
      token: () => this._token ?? '',
      keys: book.keys,
      checkpoints: {
        get: (cid) => this.api.getE2ECheckpoint(id, cid),
        put: (c, body) => this.api.putE2ECheckpoint(id, c, body),
      },
      ...(persist ? { store: e2eSyncStore(`${me}/${name}`) } : {}),
      ...(main
        ? {
            fileIds: () => book.fileIds(),
            beforePush: (x: E2EProvider) => book.beforePush(x),
            keepBase: true,
          }
        : {}),
      flushDelay: QUIET_FLUSH_MS,
      retryDelay: retryDelay(),
      ...this.o.e2e,
    })
    if (main) book.attach(p)
    const update = () => this.showSync(id)
    p.on('synced', update)
    p.on('unsyncedChanges', (e) => {
      if ((e as { number?: number })?.number) this.markUnsent(id, true)
      update()
    })
    p.on('status', update)
    p.on('refused', update)
    p.on('settled', () => {
      const open = this.opened.get(id)
      const settled = (x: SyncProvider | null | undefined) =>
        !x || (x as unknown as E2EProvider).settled
      if (open && settled(open.provider) && settled(open.mine?.provider) && !open.blobs.waiting) {
        this.markUnsent(id, false)
        this.noteSent(id)
      }
      update()
    })
    p.on('unreadable', () => (this.state.unreadable = { id, at: Date.now() }))
    p.on('withheld', () => (this.state.withheld = { id, at: Date.now() }))
    p.on('authenticationFailed', () => void this.checkSession())
    return p as unknown as SyncProvider
  }

  /** Notes whether an encrypted book's copy here may hold what Shiro Cloud does not. */
  private markUnsent(id: string, on: boolean) {
    if (this.unsent.has(id) === on) return
    if (on) this.unsent.add(id)
    else this.unsent.delete(id)
    keep(E2E_UNSENT, this.unsent.size ? [...this.unsent] : null)
  }

  private checking: Promise<void> | null = null

  /**
   * Sync refused a book. Either it is not the writer's any more, or this device's session ended
   * (signed out from another device, or expired): then the app signs out as the writer would, and
   * nothing is left reconnecting to be refused again and again. One check at a time, however many
   * books were refused together.
   */
  private checkSession(): Promise<void> {
    this.checking ??= (async () => {
      if (!this.reachable) return
      try {
        await this.api.me()
      } catch (e) {
        if (e instanceof CloudError && e.status === 401) await this.signOut(true)
      }
    })().finally(() => (this.checking = null))
    return this.checking
  }

  /** Projects whose connection was in sync and dropped: until when the drop stays unshown. */
  private dropped = new Map<string, { until: number; timer: ReturnType<typeof setTimeout> }>()
  private wasSynced = new Set<string>()

  /** A message from Shiro Cloud beside the document's changes (sync.ts). */
  private heard(id: string, payload: unknown) {
    let m: { kind?: unknown } | null
    try {
      m = typeof payload === 'string' ? (JSON.parse(payload) as { kind?: unknown }) : null
    } catch {
      return
    }
    if (m?.kind === 'refused') this.state.refused = { id, at: Date.now() }
    // An agent exported the book: the file is in the project, under Exports.
    if (m?.kind === 'exported') {
      const x = m as { by?: unknown; name?: unknown; path?: unknown }
      const ok = (v: unknown, max: number): v is string =>
        typeof v === 'string' && v.trim().length > 0 && v.length <= max
      if (ok(x.by, 80) && ok(x.name, 300) && ok(x.path, 400) && x.path.startsWith('Exports/'))
        this.state.exported = { id, by: x.by, name: x.name, path: x.path, at: Date.now() }
    }
    // Shiro Cloud lacks files the project points to: this device sends those it still has.
    const hashes = (m as { hashes?: unknown } | null)?.hashes
    if (m?.kind === 'need' && Array.isArray(hashes))
      void this.opened
        .get(id)
        ?.blobs.offer(hashes.filter((h): h is string => typeof h === 'string'))
        .catch(() => undefined)
  }

  /** The open project's sync, as the account button shows it. */
  private showSync(id: string, provider?: SyncProvider) {
    if (this.state.sync?.id !== id) return
    const open = this.opened.get(id)
    const p = provider ?? open?.provider ?? null
    const waiting = (p?.unsyncedChanges ?? 0) + (open?.blobs.waiting ?? 0)
    // A connection that was in sync and dropped is given a moment to come back before the
    // writer is shown anything (RECONNECT_GRACE_MS): what was on screen stays, with its count.
    if (p?.isSynced) {
      this.wasSynced.add(id)
      const d = this.dropped.get(id)
      if (d) clearTimeout(d.timer)
      this.dropped.delete(id)
    } else if (p && this.wasSynced.has(id) && !open?.blobs.problem) {
      let d = this.dropped.get(id)
      if (!d) {
        const ms = this.o.reconnectGraceMs ?? RECONNECT_GRACE_MS
        d = { until: Date.now() + ms, timer: setTimeout(() => this.showSync(id), ms + 10) }
        this.dropped.set(id, d)
      }
      if (Date.now() < d.until) {
        const shown = this.state.sync.status === 'waiting' || waiting ? 'waiting' : 'synced'
        this.state.sync = { id, waiting, status: shown }
        return
      }
    } else if (!p) {
      this.wasSynced.delete(id)
      const d = this.dropped.get(id)
      if (d) clearTimeout(d.timer)
      this.dropped.delete(id)
    }
    const status: SyncStatus = !p
      ? 'offline'
      : open?.blobs.problem === 'gone'
        ? 'gone'
        : (open?.blobs.problem === 'full' && open.blobs.waiting) || p.isFull
          ? 'full'
          : !p.isSynced
            ? 'connecting'
            : waiting
              ? 'waiting'
              : 'synced'
    this.state.sync = { id, waiting, status }
  }

  private personal: {
    me: string
    fs: YDocFs
    blobs: CloudBlobs
    provider: SyncProvider | null
    local: IndexeddbPersistence | null
  } | null = null

  /**
   * The writer's personal inbox (core/src/inbox.ts): captures not yet filed into a project, the
   * device copy first, then live sync when reachable. Null when signed out. Its files (pictures,
   * PDFs, clipped pages) count toward the writer's storage like a project's.
   */
  async inbox(): Promise<VaultFs | null> {
    const me = this.state.account?.id
    if (!me) return null
    if (this.personal?.me === me) {
      if (!this.personal.provider && this.reachable)
        this.personal.provider = this.providerFor('inbox', this.personal.fs.doc, inboxDocName(me))
      return this.personal.fs
    }
    this.closeInbox()
    const doc = new Y.Doc()
    const persist = this.o.persist ?? typeof indexedDB !== 'undefined'
    const local = persist ? new IndexeddbPersistence(`shiro-${me}-inbox`, doc) : null
    if (local) await local.whenSynced
    const provider = this.reachable ? this.providerFor('inbox', doc, inboxDocName(me)) : null
    const blobs = new CloudBlobs(
      { get: (h) => this.api.getInboxBlob(h), put: (h, d) => this.api.putInboxBlob(h, d) },
      () => this.reachable,
      persist ? new IndexedDbSpool(`${me}-inbox`) : null,
      undefined,
      undefined,
      this.filesFor(`${me}-inbox`),
    )
    const fs = new YDocFs(doc, blobs)
    this.personal = { me, fs, blobs, provider, local }
    return fs
  }

  private closeInbox(clear = false) {
    const p = this.personal
    if (!p) return
    p.provider?.destroy()
    if (clear) void p.local?.clearData().catch(() => undefined)
    this.personal = null
  }

  /** A cloud project as a vault: the device copy first, then live sync when reachable. */
  async fs(id: string): Promise<VaultFs> {
    let open = this.opened.get(id)
    if (!open) {
      // An encrypted book opens only on an unlocked device (E2ELockedError otherwise): its keys
      // first, before anything of it is read.
      const keys = await this.keysOf(id)
      const doc = new Y.Doc()
      const persist = this.o.persist ?? typeof indexedDB !== 'undefined'
      const local = persist
        ? new IndexeddbPersistence(`shiro-${this.state.account?.id ?? 'guest'}-${id}`, doc)
        : null
      // The device copy may hold changes not uploaded yet: the browser must not clear it on its
      // own when space runs low, or after weeks without a visit (Safari).
      if (persist && typeof navigator !== 'undefined')
        void navigator.storage?.persist?.().catch(() => false)
      if (local) await local.whenSynced
      // What the shell kept of changes not sent comes back, should this copy have lost it.
      if (!keys) await this.replay(doc, id, id)
      const blobs: CloudBlobs = new CloudBlobs(
        keys
          ? sealedFiles(this.api, id, keys)
          : { get: (h) => this.api.getBlob(id, h), put: (h, d) => this.api.putBlob(id, h, d) },
        () => this.reachable,
        persist ? new IndexedDbSpool(`${this.state.account?.id ?? 'guest'}-${id}`) : null,
        () => {
          this.showSync(id)
          this.sentCheck(id)
        },
        undefined,
        // An encrypted book's files are never kept readable on disk.
        keys ? null : this.filesFor(`${this.state.account?.id ?? 'guest'}-${id}`),
      )
      const book = keys
        ? new E2EBook(this.api, id, keys, doc, () => blobs, {
            onDrop: (c) => (this.state.dropped = { id, checkpoint: c.id, at: Date.now() }),
          })
        : null
      const fs = new YDocFs(
        doc,
        blobs,
        undefined,
        deviceStore(`shiro-device-${this.state.account?.id ?? 'guest'}-${id}`),
      )
      // What the writer's role does not allow never reaches the shared document (roles.ts). Of
      // that, what is the writer's own stays on this device, also when the app is closed.
      const ownDoc = new Y.Doc()
      const own = persist
        ? new IndexeddbPersistence(`shiro-${this.state.account?.id ?? 'guest'}-${id}-own`, ownDoc)
        : null
      if (own) await own.whenSynced
      const shared = new RoleFs(
        fs,
        () => this.access(id) ?? { role: 'owner' },
        undefined,
        () => docFolders(doc),
        new YDocFs(ownDoc, new MemoryBlobStore()),
      )
      open = {
        doc,
        fs,
        blobs,
        provider: null,
        local,
        mine: null,
        vault: shared,
        presence: null,
        own,
        e2e: book,
      }
      this.opened.set(id, open)
      // The writer's changes are followed: what waits to be sent, and the shell's copy of it.
      if (!book) open.unfollow = this.follow(id, doc, id, true)
      if (this.reachable) open.provider = this.providerFor(id, doc)
      open.presence = this.presenceFor(id, open.provider)
      const m = projectMaps(doc)
      if (!m.files.size && open.provider)
        await synced(open.provider, this.o.firstSyncMs ?? 20000, this.o.connectedSyncMs ?? 120_000)
      if (!m.files.size && !open.provider) {
        book?.close()
        this.opened.delete(id)
        throw new Error('This project was never kept offline on this device.')
      }
      // Still nothing, and Shiro Cloud has not answered: the book is not empty, it has not come
      // yet. Opened like this, a new project.json would be written into it, over the real one.
      if (!m.files.size && open.provider && !open.provider.isSynced) {
        open.presence?.stop()
        open.provider.destroy()
        book?.close()
        this.opened.delete(id)
        throw new Error('Shiro Cloud has not sent this project yet. Try again in a moment.')
      }
      // Conversations and drafts are the writer's own (AI spec section 8).
      const me = this.state.account?.id
      if (me) {
        const mineDoc = new Y.Doc()
        const mineLocal = persist
          ? new IndexeddbPersistence(`shiro-${me}-${id}-private`, mineDoc)
          : null
        if (mineLocal) await mineLocal.whenSynced
        if (!keys) await this.replay(mineDoc, id, privateDocName(id, me))
        const mineProvider = this.reachable
          ? this.providerFor(id, mineDoc, privateDocName(id, me))
          : null
        open.mine = { doc: mineDoc, provider: mineProvider, local: mineLocal }
        const unmine = book ? null : this.follow(id, mineDoc, privateDocName(id, me), false)
        const unbook = open.unfollow
        if (unmine) open.unfollow = () => (unbook?.(), unmine())
        const mineFs = new YDocFs(mineDoc, new MemoryBlobStore())
        open.vault = new PrivateRoutedFs(shared, mineFs)
        // What older builds kept in the shared document moves to the owner's.
        if ((this.role(id) ?? 'owner') === 'owner')
          await movePrivateFiles(fs, mineFs).catch(() => 0)
      }
      if (book) this.followE2E(id, open)
      // The book has a copy on this device now: it opens here offline too.
      if (!this.deviceBook(id)?.since) this.setBook(id, { since: Date.now() })
      const measured = id
      setTimeout(() => void this.measure(measured).catch(() => null), 3000)
    }
    // Opened before without a connection (no network then, or Offline mode): connect now.
    this.connectOpened()
    // Another project opened: the writer is no longer in a scene of the last one.
    const before = this.state.sync?.id
    if (before && before !== id) this.opened.get(before)?.presence?.sender.move(NOWHERE)
    this.state.sync = { id, status: 'connecting', waiting: 0 }
    this.showSync(id)
    this.showPeers(id)
    return open.vault
  }

  /**
   * What an open encrypted book needs beside its connection: its copy is marked as holding
   * unsent changes as soon as the writer changes it (also offline), and its card follows it.
   */
  private followE2E(id: string, open: Open) {
    let timer: ReturnType<typeof setTimeout> | null = null
    const changed = (_: Uint8Array, origin: unknown) => {
      // What came from Shiro Cloud or from the device's own copy is not the writer's change.
      if (origin instanceof E2EProvider || origin instanceof IndexeddbPersistence) return
      this.markUnsent(id, true)
    }
    const card = () => {
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        void this.refreshCard(id)
      }, CARD_AFTER_MS)
    }
    open.doc.on('update', changed)
    open.doc.on('update', card)
    open.mine?.doc.on('update', changed)
    open.stop = () => {
      if (timer) clearTimeout(timer)
      open.doc.off('update', changed)
      open.doc.off('update', card)
      open.mine?.doc.off('update', changed)
      open.e2e?.close()
    }
    // A card written offline, or by a build that knew less, is brought up to date at once.
    void this.refreshCard(id)
  }

  /** The days an encrypted book can be brought back to (its restore points, newest of each day). */
  async e2eDays(id: string): Promise<ProjectSnapshot[]> {
    await this.fs(id)
    return this.opened.get(id)!.e2e!.days()
  }

  /** Brings an encrypted book back to one of those days, from this device. */
  async e2eRestore(id: string, checkpoint: string) {
    await this.fs(id)
    return this.opened.get(id)!.e2e!.restore(checkpoint)
  }

  /**
   * "Lock now", and signing out: this device forgets the key of encrypted books, and its copies
   * of them. A copy holding changes Shiro Cloud does not have is the only one of them, so
   * locking waits for it ('waiting') unless forced, and a forced lock keeps that copy here: it
   * goes up after the next unlock.
   */
  async lockE2E(force = false): Promise<'done' | 'waiting'> {
    const me = this.state.account?.id
    const holds = (id: string) => {
      const p = this.opened.get(id)
      if (!p) return this.unsent.has(id)
      return (
        this.unsent.has(id) ||
        p.blobs.waiting > 0 ||
        !!p.provider?.unsyncedChanges ||
        !!p.mine?.provider?.unsyncedChanges
      )
    }
    // The listed ones, and any still open here that Shiro Cloud stopped listing as encrypted.
    const ids = [
      ...new Set([...this.sealed, ...[...this.opened].filter(([, p]) => p.e2e).map(([id]) => id)]),
    ]
    if (!force && ids.some(holds)) return 'waiting'
    for (const id of ids) {
      const keepCopy = holds(id)
      const p = this.opened.get(id)
      if (p) {
        p.presence?.stop()
        p.stop?.()
        p.provider?.destroy()
        p.mine?.provider?.destroy()
        if (!keepCopy) {
          await p.local?.clearData().catch(() => undefined)
          await p.mine?.local?.clearData().catch(() => undefined)
          await p.own?.clearData().catch(() => undefined)
          await p.blobs.discard()
        }
        this.opened.delete(id)
        if (this.state.sync?.id === id) {
          this.state.sync = null
          this.state.peers = []
          this.state.agents = null
        }
      }
      if (!keepCopy && me) await dropCopies(me, id)
    }
    this.cards.clear()
    await this.e2e.lock()
    // What the app keeps of them outside their copies (the AI history's text, the openings,
    // voice notes) goes too, for every encrypted book this device has known.
    const known = [...new Set([...ids, ...this.pinned])]
    for (const fn of this.lockHooks)
      await Promise.resolve()
        .then(() => fn(known))
        .catch(() => undefined)
    this.state.listed++
    return 'done'
  }

  /** What else forgets encrypted books when this device locks them (`onLockE2E`). */
  private lockHooks = new Set<(books: string[]) => unknown>()

  /**
   * Runs `fn` each time this device locks its encrypted books (Lock now, and signing out), with
   * every encrypted book it has known, so the app can erase what it kept of them outside their
   * copies. Returns what stops it.
   */
  onLockE2E(fn: (books: string[]) => unknown): () => void {
    this.lockHooks.add(fn)
    return () => this.lockHooks.delete(fn)
  }

  /**
   * The analysis lease (docs/analysis section 10.5) of an open cloud project: every claim in its
   * awareness and this device's client id, or null without a connection. `watch` hears every
   * change of awareness, a renewal included.
   */
  lease(id: string): {
    me: number
    claims: () => { client: number; n: number; user: string }[]
    set: (n: number | null) => void
    watch: (cb: () => void) => () => void
  } | null {
    const open = this.opened.get(id)
    const awareness = open?.provider?.awareness
    const sender = open?.presence?.sender
    if (!awareness || !sender) return null
    return {
      me: awareness.clientID,
      claims: () => leaseClaims(awareness.getStates()),
      set: (n) => sender.lease(n),
      watch: (cb) => {
        awareness.on('change', cb)
        return () => awareness.off('change', cb)
      },
    }
  }

  /** Shares this device's place in a project, and follows the others'. */
  private presenceFor(id: string, provider: SyncProvider | null): Open['presence'] {
    const awareness = provider?.awareness
    const me = this.state.account?.id
    if (!awareness || !me) return null
    // Moves at most four times a second; the provider sends them with the text's own batches.
    const sender = new PresenceSender(awareness, me, { every: 250 }, detectDevice())
    sender.away(this.awayNow())
    // A connection made again: the World page and whom this device follows hold through it.
    const kept = this.kept.get(id)
    if (kept) {
      sender.world(kept.world)
      sender.follow(kept.follow)
      sender.lens(kept.lens)
    }
    const change = () => this.showPeers(id)
    awareness.on('change', change)
    return {
      sender,
      stop: () => {
        awareness.off('change', change)
        sender.destroy()
      },
    }
  }

  private showPeers(id: string) {
    if (this.state.sync?.id !== id) return
    const awareness = this.opened.get(id)?.provider?.awareness
    const next = awareness
      ? peersFrom(awareness.getStates(), this.state.account?.id ?? null, awareness.clientID)
      : []
    if (JSON.stringify(next) !== JSON.stringify(this.state.peers)) this.state.peers = next
    const agents = awareness ? agentsFrom(awareness.getStates()) : null
    if (JSON.stringify(agents) !== JSON.stringify(this.state.agents)) this.state.agents = agents
    this.pace(id)
  }

  /** Changes go out every half second while someone else is in the writer's scene, else slower. */
  private pace(id: string) {
    const open = this.opened.get(id)
    const conf = open?.provider?.configuration
    if (!open || !conf) return
    const scene = open.presence?.sender.scene ?? null
    const together = !!scene && this.state.peers.some((p) => p.scene === scene)
    const delay = together ? LIVE_FLUSH_MS : QUIET_FLUSH_MS
    if (conf.flushDelay === delay) return
    conf.flushDelay = delay
    // Someone just came: what waits goes now rather than after the slow delay.
    if (together) open.provider?.flushPendingUpdates?.()
  }

  /**
   * Away (docs/coediting/README.md): no key, click or scroll for `AWAY_IDLE_MS`, or the window
   * hidden for `AWAY_HIDDEN_MS`, and the others see this writer faded, their caret gone. Closing
   * the window takes them out of the book at once rather than when the server times them out.
   */
  private watchAway() {
    let active = Date.now()
    let hiddenAt: number | null = null
    let since: number | null = null
    const set = (next: number | null) => {
      if ((next === null) === (since === null)) return
      since = next
      for (const p of this.opened.values()) p.presence?.sender.away(next)
    }
    const check = () => {
      const now = Date.now()
      if (hiddenAt !== null && now - hiddenAt >= AWAY_HIDDEN_MS) set(hiddenAt)
      else if (now - active >= AWAY_IDLE_MS) set(active)
      else set(null)
    }
    const touch = () => {
      const was = active
      active = Date.now()
      if (since !== null || active - was > 1000) check()
    }
    for (const e of ['keydown', 'pointerdown', 'wheel', 'touchstart'] as const)
      window.addEventListener(e, touch, { capture: true, passive: true })
    if (typeof document !== 'undefined')
      document.addEventListener('visibilitychange', () => {
        hiddenAt = document.visibilityState === 'hidden' ? Date.now() : null
        if (hiddenAt === null) touch()
      })
    setInterval(check, 15000)
    this.awayNow = () => since
    window.addEventListener('pagehide', () => {
      for (const p of this.opened.values()) {
        p.presence?.stop()
        p.provider?.awareness?.setLocalState(null)
        p.provider?.flushPendingUpdates?.()
      }
    })
  }
  /** Away since then, for a sender made later; null while the writer is here. */
  private awayNow: () => number | null = () => null

  /** Who a device in an open cloud project is: the writer's id its awareness shares, if any. */
  clientUser(id: string, client: number): string | null {
    const state = this.opened.get(id)?.provider?.awareness?.getStates().get(client)
    return parseShared(state)?.user ?? null
  }

  /** Which member wrote each comment and reply of an open project, as Shiro Cloud notes it. */
  commentMembers(id: string): Map<string, string> | null {
    const live = this.opened.get(id)?.fs.liveText(COMMENTS_FILE)
    return live ? commentMembers(live.text) : null
  }

  /** Where the writer is in a cloud project: a scene and a paragraph, or neither. */
  here(id: string, spot: Spot | null) {
    this.opened.get(id)?.presence?.sender.move(spot ?? NOWHERE)
    if (this.state.sync?.id === id) this.pace(id)
  }

  /** The writer is typing a reply in a comment's thread (null: they stopped). */
  replying(id: string, comment: string | null) {
    this.opened.get(id)?.presence?.sender.replying(comment)
  }

  /** What this device shares beyond its place in Write, per project, for a sender made again. */
  private kept = new Map<
    string,
    { world: string | null; follow: string | null; lens: string | null }
  >()
  private keep(
    id: string,
    k: Partial<{ world: string | null; follow: string | null; lens: string | null }>,
  ) {
    const next = { world: null, follow: null, lens: null, ...this.kept.get(id), ...k }
    if (next.world === null && next.follow === null && next.lens === null) this.kept.delete(id)
    else this.kept.set(id, next)
  }

  /**
   * The lens the project is on screen in, or null once another project (or none) is: Shiro Cloud
   * tells an outside agent which book the writer has open from it.
   */
  inLens(id: string, lens: string | null) {
    this.keep(id, { lens })
    this.opened.get(id)?.presence?.sender.lens(lens)
  }

  /** The page the writer has open in World or Research (`Peer.world`), or null outside it. */
  inWorld(id: string, place: string | null) {
    this.keep(id, { world: place })
    this.opened.get(id)?.presence?.sender.world(place)
  }

  /** Whom this device follows in a cloud project, by peer key, so they do not see its caret. */
  following(id: string, key: string | null) {
    this.keep(id, { follow: key })
    this.opened.get(id)?.presence?.sender.follow(key)
  }

  /** The writer typed in the scene they are in. */
  typed(id: string) {
    this.opened.get(id)?.presence?.sender.typed()
  }

  /** The writer's sprint in a cloud project, shared with the others in it; null when it ends. */
  sprinting(id: string, s: SprintShare | null) {
    this.opened.get(id)?.presence?.sender.sprint(s)
  }

  /** Resolves once what this device changed in a cloud project reached Shiro Cloud. */
  async flush(id: string) {
    const open = this.opened.get(id)
    if (!open) return
    await open.blobs.flush()
    // What waits for the next batch goes now.
    open.provider?.flushPendingUpdates?.()
    if (open.provider) await uploaded(open.provider, 60000)
  }

  /** Resolves once the personal inbox's changes and files reached the server. */
  async flushInbox() {
    const p = this.personal
    if (!p) return
    await p.blobs.flush()
    if (p.blobs.waiting) throw new Error('The upload did not finish. Try again.')
    if (p.provider) await uploaded(p.provider, 60000)
  }

  /** The project's shared document as a vault, without the writer's private files. */
  private async shared(id: string): Promise<YDocFs> {
    await this.fs(id)
    return this.opened.get(id)!.fs
  }

  /** Uploads a local project as a new cloud project. Resolves once everything reached the server. */
  async moveToCloud(
    from: VaultFs,
    p: {
      title: string
      type: CloudProject['type']
      language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      e2e?: boolean
    },
  ): Promise<string> {
    const id = await this.create(p)
    const fs = await this.shared(id)
    await vaultToDoc(from, fs)
    // A local project's conversations come along, into the writer's own document.
    const { vault, mine } = this.opened.get(id)!
    if (mine)
      for (const root of PRIVATE_PATHS)
        if (await from.exists(root)) await copyTree(from, vault, root)
    const open = this.opened.get(id)!
    await open.blobs.flush()
    if (open.provider) await uploaded(open.provider, 60000)
    if (open.e2e) await this.refreshCard(id)
    return id
  }

  /**
   * Makes an encrypted book of a readable cloud book, or the other way round (docs/sync/e2e.md,
   * Converting): a new book is made and filled from this one, and once every file is there and
   * uploaded, this one goes to Recently deleted. The book's cloud history, its sharing and its
   * webhooks stay with the old one. Returns the new book's id.
   */
  async convert(
    id: string,
    p: {
      title: string
      type: CloudProject['type']
      language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'
      e2e: boolean
    },
  ): Promise<string> {
    if ((this.role(id) ?? 'owner') !== 'owner') throw new Error('Only the owner can do this.')
    await this.settle(id)
    const from = await this.shared(id)
    const old = this.opened.get(id)!
    const next = await this.create(p)
    try {
      const to = await this.shared(next)
      const r = await docToVault(from, to)
      if (r.missing.length)
        throw new Error(
          `${r.missing.length} files could not be read, so the book is kept as it is: ${r.missing.slice(0, 3).join(', ')}`,
        )
      const made = this.opened.get(next)!
      if (made.mine)
        for (const root of PRIVATE_PATHS)
          if (await old.vault.exists(root)) await copyTree(old.vault, made.vault, root)
      await made.blobs.flush()
      if (made.blobs.waiting) throw new Error('The upload did not finish. Try again.')
      if (made.provider) await uploaded(made.provider, 120000)
      if (made.mine?.provider) await uploaded(made.mine.provider, 60000)
      if (made.e2e) await this.refreshCard(next)
    } catch (e) {
      // Nothing of the old book was touched: the half-made one is taken away.
      await this.api.deleteProject(next).catch(() => undefined)
      await this.dropProject(next)
      throw e
    }
    await this.api.deleteProject(id)
    await this.dropProject(id)
    return next
  }

  /**
   * Makes an encrypted book again under a new book key (docs/sync/e2e.md, Replacing the keys):
   * after the account's keys were replaced, whoever had the old ones and a copy of Shiro Cloud's
   * data still has this book's key, and with it what is written from now on. As converting does:
   * a new book is made, filled and checked, and this one goes to Recently deleted. Returns the new
   * book's id.
   */
  async rekey(id: string): Promise<string> {
    if (!this.isE2E(id)) throw new Error('This book is not encrypted.')
    const row = this.row(id)
    const card = row ? await this.cardOf(row) : null
    return this.convert(id, {
      title: card?.title ?? E2E_TITLE,
      type: (card?.type as CloudProject['type'] | undefined) ?? row?.type ?? 'novel',
      language: card?.language ?? row?.language ?? 'en',
      e2e: true,
    })
  }

  /** Writes a cloud project into a folder as a plain vault. */
  async download(id: string, to: VaultFs) {
    return docToVault(await this.shared(id), to)
  }

  async remove(id: string) {
    await this.settle(id)
    await this.api.deleteProject(id)
    await this.dropProject(id)
  }

  /** Someone a project is shared with leaves it; the owner keeps it. */
  async leave(id: string) {
    const me = this.state.account?.id
    if (!me) return
    await this.settle(id)
    await this.api.removeMember(id, me)
    await this.dropProject(id)
  }

  /**
   * Sends what this device still holds for a project before it lets the project go: dropping it
   * erases the device's copy, which may be the only one of a change or a file. Throws, and keeps
   * everything, when that cannot finish now.
   */
  private async settle(id: string, ms = 20000) {
    const open = this.opened.get(id)
    if (!open) return
    await open.blobs.flush()
    const unsent = () =>
      open.blobs.waiting +
      (open.provider?.unsyncedChanges ?? 0) +
      (open.mine?.provider?.unsyncedChanges ?? 0)
    try {
      if (open.blobs.waiting) throw new Error('waiting')
      if (open.provider) await uploaded(open.provider, ms)
      if (open.mine?.provider) await uploaded(open.mine.provider, ms)
    } catch {
      throw new Error(
        `${unsent() || 'Some'} changes on this device have not reached Shiro Cloud yet. Connect, let them upload, and try again.`,
      )
    }
  }

  /** Drops the device's copy of a cloud project. */
  private async dropProject(id: string) {
    const open = this.opened.get(id)
    open?.presence?.stop()
    open?.stop?.()
    open?.provider?.destroy()
    open?.mine?.provider?.destroy()
    const sealed = this.isE2E(id)
    this.sealed.delete(id)
    if (sealed) {
      const me = this.state.account?.id
      this.cards.delete(id)
      this.markUnsent(id, false)
      if (me) await dropCopies(me, id, false)
    }
    await open?.local?.clearData().catch(() => undefined)
    await open?.mine?.local?.clearData().catch(() => undefined)
    await open?.own?.clearData().catch(() => undefined)
    await open?.blobs.discard()
    open?.unfollow?.()
    const me = this.state.account?.id
    if (!open && me)
      await this.filesFor(`${me}-${id}`)
        ?.clear()
        .catch(() => undefined)
    void this.mirrorBuf?.clear(this.mirrorName(id))
    this.dropBook(id)
    this.opened.delete(id)
    this.known.delete(id)
    if (this.state.sync?.id === id) {
      this.state.peers = []
      this.state.agents = null
    }
    keep(
      PROJECTS,
      (load<CloudProject[]>(PROJECTS) ?? []).filter((x) => x.id !== id),
    )
  }
}

const NOWHERE: Spot = { scene: null, block: null }

/**
 * Erases what this device keeps of an encrypted book that is not open: its copies (the book, the
 * writer's own document, their own files), what it remembers of their sync, and the recovery
 * copies. `copies` false leaves the documents to the caller, which holds them open.
 */
async function dropCopies(me: string, id: string, copies = true) {
  await forgetE2ESync(`${me}/${id}`)
  await forgetE2ESync(`${me}/${privateDocName(id, me)}`)
  if (!copies) return
  if (typeof indexedDB !== 'undefined')
    for (const name of [`shiro-${me}-${id}`, `shiro-${me}-${id}-private`, `shiro-${me}-${id}-own`])
      await new Promise<void>((resolve) => {
        const r = indexedDB.deleteDatabase(name)
        r.onsuccess = r.onerror = r.onblocked = () => resolve()
      })
  await new IndexedDbSpool(`${me}-${id}`)
    .list()
    .then(async (items) => {
      const spool = new IndexedDbSpool(`${me}-${id}`)
      for (const f of items) await spool.delete(f.hash)
    })
    .catch(() => undefined)
  if (typeof localStorage === 'undefined') return
  const prefix = `shiro-device-${me}-${id}:`
  const gone: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith(prefix)) gone.push(k)
  }
  for (const k of gone) localStorage.removeItem(k)
}

async function copyTree(from: VaultFs, to: VaultFs, dir: string) {
  for (const e of await from.list(dir)) {
    const p = `${dir}/${e.name}`
    if (e.kind === 'dir') await copyTree(from, to, p)
    else await to.write(p, await from.read(p))
  }
}

/**
 * Waits for a project's first sync: `ms` for the connection, then up to `connectedMs` in all once
 * it is made, since the book is coming then, however long it is.
 */
function synced(p: SyncProvider, ms: number, connectedMs = ms) {
  return new Promise<void>((resolve) => {
    if (p.isSynced) return resolve()
    const start = Date.now()
    let t = setTimeout(resolve, ms)
    p.on('status', (e) => {
      if ((e as { status?: unknown })?.status !== 'connected' || p.isSynced) return
      clearTimeout(t)
      t = setTimeout(resolve, Math.max(0, connectedMs - (Date.now() - start)))
    })
    p.on('synced', () => {
      clearTimeout(t)
      resolve()
    })
  })
}

function uploaded(p: SyncProvider, ms: number) {
  return new Promise<void>((resolve, reject) => {
    const check = () => p.isSynced && p.unsyncedChanges === 0
    if (check()) return resolve()
    const t = setTimeout(() => reject(new Error('The upload did not finish. Try again.')), ms)
    const done = () => {
      if (!check()) return
      clearTimeout(t)
      resolve()
    }
    p.on('synced', done)
    p.on('unsyncedChanges', done)
  })
}

/**
 * The device's own files of a cloud project in localStorage: crash recovery copies (small, few,
 * cleared on every save) and Shiro's rewrites waiting in a scene.
 */
function deviceStore(prefix: string): DeviceStore | undefined {
  if (typeof localStorage === 'undefined') return undefined
  const keep = (path: string) =>
    path.startsWith('.shiro/cache/recovery/') || path.startsWith('.shiro/cache/pending/')
  return {
    load() {
      const out: Record<string, string> = {}
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)
        if (!k?.startsWith(`${prefix}:`)) continue
        const path = k.slice(prefix.length + 1)
        const v = localStorage.getItem(k)
        if (v !== null && keep(path)) out[path] = v
      }
      return out
    },
    save(path, text) {
      if (!keep(path)) return
      if (text === null) localStorage.removeItem(`${prefix}:${path}`)
      else localStorage.setItem(`${prefix}:${path}`, text)
    },
  }
}

/**
 * A cloud book's cover for its summary: the open document's when it is open here (it may be newer
 * than the list), else Shiro Cloud's.
 */
function coverOf(live: string | null, listed: string | undefined): { coverFile?: string } {
  const hash = live ?? listed
  return hash ? { coverFile: hash } : {}
}
