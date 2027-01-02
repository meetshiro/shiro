import type { Desk } from '../desk/types'
import type { Hardware, LineIo } from '@shiro/ai'
import {
  readBookPenName,
  bookLanguages,
  readPublish,
  settingUpOf,
  typeOf,
  type AgentRole,
  type CaptureAsk,
  type CreateOptions,
  type ImportSource,
  type ProjectOrigin,
  type ProjectSummary,
  type SeriesFile,
  type SettingUp,
  type Storage,
  type Vault,
  type VaultFs,
} from '@shiro/core'
import { inject, type InjectionKey } from 'vue'
import type { AppStorePurchases } from '../appStore'
import type { Cloud } from '../cloud/cloud'
import type { NativeDictation } from '../dictation'
import type { NativeSpeech } from '../speech'
import type { HandoffPlace, NativeApp } from '../native/types'

/** Where projects live on this platform: vault folders on desktop, memory in the browser demo. */
export interface Backend {
  kind: 'desktop' | 'web'
  /**
   * The in-memory preview (development and the end-to-end tests), which opens on the sample shelf:
   * the first run, the lens tours and the tips wait there until asked for (docs/onboarding).
   */
  demo?: boolean
  /**
   * Projects live in Shiro Cloud only (the web and phone apps): there is no folder on the device to
   * keep one in, so a new project cannot be made "on this computer".
   */
  cloudOnly?: boolean
  /** Projects this device knows, most recently opened first. */
  list(): Promise<ProjectSummary[]>
  /** The file system of one project, by its summary id. */
  fs(id: string): Promise<VaultFs>
  /**
   * Creates a new project and returns its id, or null when the writer cancels. `fill` writes the
   * project's files instead of an empty vault (imports).
   */
  create(
    opts: CreateOptions & {
      chooseLocation?: boolean
      fill?: (fs: VaultFs) => Promise<unknown>
      /** Where the project lives; cloud needs a signed-in account. */
      storage?: Storage
      /** Where a cloud book came from, for Shiro admin; a book on this device keeps none. */
      origin?: ProjectOrigin
      /** A cloud book made end-to-end encrypted (docs/sync/e2e.md): the device must be unlocked. */
      e2e?: boolean
    },
  ): Promise<string | null>
  /** The folder a new local project with this title would get, as the writer reads it (desktop). */
  newProjectLocation?(title: string): Promise<string>
  /** Asks for the folder new projects go in, and remembers it (desktop). False when cancelled. */
  pickNewProjectLocation?(): Promise<boolean>
  /**
   * Opens an existing folder as a project (desktop). Null when cancelled. A folder that is not a
   * Shiro project yet is a Carnet or a book as `choose` answers, from a guess (core
   * `kindForFolder`); null there cancels, and the folder is not added
   * (docs/specs/2026-12-06-carnet.md, "Opening a folder").
   */
  openFolder?(
    choose?: (guess: 'carnet' | 'book') => Promise<'carnet' | 'book' | null>,
  ): Promise<string | null>
  /** Marks a project as just opened. */
  touch?(id: string): Promise<void>
  /** Calls back with changed paths when files change outside Shiro. Returns an unsubscribe. */
  /**
   * Calls back with the paths that changed outside Shiro (docs/analysis section 10.1): files of
   * the book, Shiro's own `.shiro/` files it did not write, files of its series' or universe's
   * folder (`from.group`, relative to that folder), and in a cloud project another device's or
   * co-author's changes (`from.sync`, with `typed` the files changed by live typing).
   */
  watch?(id: string, onChange: (paths: string[], from?: WatchFrom) => void): Promise<() => void>
  /** Where the project lives, for "Reveal in folder" and the storage tag. */
  location?(id: string): string | undefined
  /** Shows a file or folder of a project (path from its root) in the file manager (desktop). */
  reveal?(id: string, path: string): Promise<void>
  /** The series, then the universe, that hold a project. Empty for a standalone book. */
  groups?(id: string): Promise<GroupInfo[]>
  /** Turns a standalone project into book 1 of a new series. Returns the project's id after the move. */
  startSeries?(id: string, name: string): Promise<string>
  /**
   * Moves a standalone book into a series, at its end, in a folder named `folder` (or a free name
   * beside it). Its World and Research were merged into the series' before (core `applyMerge`),
   * so the book's own World, Research and custom kinds are dropped. Returns the book's id after
   * the move (docs/series/joining-books.md).
   */
  joinSeries?(group: GroupInfo, id: string, folder: string): Promise<string>
  /** Adds a new book at the end of a series. Returns the new project's id. */
  addBook?(
    group: GroupInfo,
    opts: CreateOptions & { fill?: (fs: VaultFs) => Promise<unknown> },
  ): Promise<string>
  /** API keys: the OS keychain on desktop, this tab only on the web. */
  secrets?: Secrets
  /** This computer's memory and chip, for the local model recommendation (desktop). */
  hardware?(): Promise<Hardware>
  /** Shiro's own local models (desktop): downloads and the llama.cpp server. */
  local?: LocalModels
  /** A fetch for model providers, when the platform needs its own (CORS-free on desktop). */
  fetch?: typeof fetch
  /**
   * Gets a web page or one of its files for a clip, on the writer's click: past CORS on desktop,
   * through Shiro Cloud on the web. Without it, the browser's own fetch is tried.
   */
  getPage?(url: string): Promise<{ url: string; type: string; data: Uint8Array }>
  /**
   * Asks for something to import in a native dialog (desktop): a folder (a Scrivener project, a
   * Markdown folder) or a file. Null when cancelled. The browser uses file inputs instead.
   */
  pickImport?(kind: 'folder' | 'file'): Promise<(ImportSource & { done(): void }) | null>
  /**
   * Saves an exported file where the writer chooses: a native dialog (desktop), the share sheet
   * (iPhone). Resolves to its path, or its name on a phone; null when cancelled.
   */
  saveFile?(name: string, data: Uint8Array): Promise<string | null>
  /**
   * Holds the computer's idle sleep off while Shiro works on a long task, or lets it sleep again
   * (desktop). Resolves to whether it is held. Without it, a browser holds the screen awake.
   */
  keepAwake?(on: boolean): Promise<boolean>
  /** A system notification, for a task that needs the writer while the app is not in front. */
  notify?(title: string, body: string): Promise<void>
  /** Saves a folder of text files (a skill) inside a folder the writer picks (desktop). */
  saveFolder?(name: string, files: Record<string, string>): Promise<string | null>
  /** The writer's Shiro account and cloud projects, when this platform offers them. */
  cloud?: Cloud
  /** Opens a page in the system browser (sign in with Google or Apple). */
  openExternal?(url: string): void
  /**
   * The web: takes this very tab to Google's or Apple's sign-in page, which brings it back signed
   * in. There is no second device, so no code to compare, and an email's link opened in this
   * browser signs in at once. Without it, the page opens in the system browser and the app waits.
   */
  signInHere?(url: string): void
  /**
   * The web: Cloudflare Turnstile, started unseen in `el` as soon as the sign-in form shows, so
   * its answer is ready by the time the writer sends the form (apps/web human.ts). `asking` says
   * when Cloudflare wants a click: the form then shows `el` in a dialog, once the writer has
   * asked to sign in, and hides it again when told so. It returns what takes it away. The token
   * itself reaches Shiro Cloud through Cloud's `human` option.
   */
  humanCheck?(
    el: HTMLElement,
    o: { lang: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja'; asking(on: boolean): void },
  ): () => void
  /**
   * The app already knows where this writer came from: their first visit carried campaign tags
   * (the web, apps/web attribution). The first run then does not ask how they heard of Shiro.
   * Where nothing says (the desktop and phone apps, a visit with no tag), it asks.
   */
  sourceKnown?: boolean
  /** Automatic rotating backups of local projects (desktop; in memory in the browser preview). */
  backups?: Backups
  /** Forgets a local project without touching its folder (after Move to cloud). */
  forget?(id: string): Promise<void>
  /**
   * A phone app from an app store: plans and credits are not sold in the app (decision B6), so
   * Settings and the credits card say where to manage them instead of opening checkout.
   */
  store?: boolean
  /**
   * The iPhone and iPad app: Shiro Cloud's plans are sold through Apple's In-App Purchase, and
   * nothing else is (`store` stays true). They show only while Shiro Cloud answers that it takes
   * them (`AppStoreOffer.open`); until then the app behaves as `store` says.
   */
  appStore?: AppStorePurchases
  /**
   * This app is built without encrypted books (the iPhone app, whose build holds no encryption of
   * its own): they are listed, never made or opened here, and the writer is told where they open.
   */
  noEncryptedBooks?: boolean
  /**
   * The app's own files are on the device (desktop and the phone shells), so it opens without a
   * connection. Decks are then kept whole on the device; a web tab cannot open offline, so it
   * fetches each card as it shows.
   */
  opensOffline?: boolean
  /** That app's page in its store, where an update is taken, once it has one. */
  storeUrl?: string
  /** The local MCP server and HTTP API (desktop): off by default, one token per client. */
  localApi?: LocalApi
  /** Small files of the app's own in its data folder (desktop): the plugin library. */
  appData?: {
    read(name: string): Promise<string | null>
    write(name: string, text: string): Promise<void>
  }
  /**
   * A URL for a plugin's HTML panel (desktop), served with its own content security policy, so
   * its inline scripts run under an app that forbids them. Release frees it.
   */
  panelUrl?(html: string): Promise<{ url: string; release(): void }>
  /** Starts a local MCP server for a connector (desktop): JSON-RPC lines over stdio. */
  mcpProcess?: { spawn(command: string, args: string[]): Promise<LineIo> }
  /**
   * A connector's OAuth sign-in outside the app (desktop): a loopback redirect address, a way to
   * open the page in the system browser, and the redirect's query once the writer signed in. The
   * desktop app's passkey handoff comes back the same way. `cancel` stops listening for it here.
   */
  oauth?: {
    start(): Promise<{
      redirect: string
      open(url: string): void
      result: Promise<Record<string, string>>
      cancel?(): void
    }>
  }
  /** The system's voices for read aloud, where the webview has none (desktop, Linux). */
  speech?: NativeSpeech
  /**
   * What the writer shared into Shiro from another app (the phone's share sheet): a page's link,
   * text, pictures, files. Each share is handed over once, then forgotten by the shell.
   */
  shared?: { take(): Promise<SharedCapture[]> }
  /**
   * Links that ask for a capture (`shiro://capture…`, read by core `captureLink`): the phone's
   * home-screen widgets, Shortcuts, another app. One that opened the app is heard as soon as
   * something listens; each is heard once. Returns what stops listening.
   */
  captureLinks?: { listen(heard: (ask: CaptureAsk) => void): () => void }
  /**
   * The phone's home-screen widgets: today's line, written while the app is open and only read
   * by the widgets. It holds no book text.
   */
  widgets?: { today(snapshot: WidgetToday): Promise<void> }
  /**
   * The iPhone and iPad app's own parts from the system (native/types.ts): haptics, iPhone
   * search, Handoff, the sprint on the Lock Screen, the keyboard's commands, the document camera,
   * Pencil, notifications, the app icon. Absent everywhere else.
   */
  native?: NativeApp
  /**
   * Dictation through the shell: Whisper on this computer (desktop), or the phone's own
   * recogniser kept on the phone (iOS and Android).
   */
  dictation?: NativeDictation
  /**
   * Opens another window of the app at a route (desktop): Home, to open a second project beside
   * the first, or a project.
   */
  openWindow?(route: string): Promise<void>
  /** The Mac app: the Shiro Cloud place open here, for Handoff to the writer's iPhone or iPad. */
  handoff?(place: HandoffPlace | null): void
  /** Closes this window (desktop), saving first as the window's own close button does. */
  closeWindow?(): Promise<void>
  /**
   * The writing desk (desktop, docs/desk): the system shortcut and its capture window, the tray,
   * the sprint pill. Absent on the web and the phones, where none of it shows.
   */
  desk?: Desk
  /**
   * Newer versions of the app, where this platform can take one by itself: the web app reloads
   * onto a new build, the desktop app installs a downloaded update. Absent in the phone shells,
   * which update through their stores, and in dev builds.
   */
  updates?: Updates
}

/** What the app knows about a newer version of itself. */
export type UpdateState =
  | { status: 'none' }
  /**
   * `version` is out and can be taken now. `broken`: a part of this version could no longer be
   * loaded (the web's old chunks were cleared), so the card says so and does not wait.
   */
  | { status: 'ready'; version: string; broken?: boolean }
  /** The desktop app runs from where it cannot replace itself (a disk image, a quarantine). */
  | { status: 'unmovable' }

export interface Updates {
  /** How an update is taken: the web reloads the page, the desktop installs and restarts. */
  kind: 'refresh' | 'restart'
  /**
   * For `restart`: whether quitting installs it too. False for the Linux .deb and .rpm, whose
   * install asks for the password, so only Restart does it.
   */
  quit?: boolean
  /** This app's own version, as Settings, About shows it. */
  version: string
  /** Calls back with the state now, then at each change. Returns an unsubscribe. */
  watch(cb: (s: UpdateState) => void): () => void
  /** Looks for a newer version now (Settings, About). */
  check(): Promise<UpdateState>
  /** Takes the update, once everything is saved: reloads the page, or installs and relaunches. */
  apply(): Promise<void>
}

export interface LocalApiClient {
  id: string
  name: string
  /** It edits (the default) or only suggests: its changes then wait as proposals. */
  role: AgentRole
  createdAt: string
  /** The tool whose steps connected it (an AgentTool id), for its mark. */
  tool?: string
  /** When it last sent a request; absent until it first does. */
  lastUsedAt?: string
}

export interface LocalApiState {
  enabled: boolean
  port: number
  /** False when on but the port could not be opened. */
  running: boolean
  clients: LocalApiClient[]
}

/** A request the local server checked and forwarded; the token is already gone. */
export interface LocalApiRequest {
  client: { id: string; name: string; role: AgentRole }
  kind: 'mcp' | 'api'
  method: string
  path: string
  headers: Record<string, string>
  body: string
}

export interface LocalApiAnswer {
  status: number
  contentType: string
  body: string
}

export interface LocalApi {
  get(): Promise<LocalApiState>
  set(enabled: boolean, port?: number): Promise<LocalApiState>
  /** Connects a client; the token is shown to the writer once and kept only as a hash. */
  addClient(name: string, tool?: string): Promise<{ state: LocalApiState; token: string }>
  updateClient(
    id: string,
    change: { role?: AgentRole; name?: string; remove?: boolean },
  ): Promise<LocalApiState>
  /** Gives a client a new token; the old one stops working at once. */
  newKey(id: string): Promise<{ state: LocalApiState; token: string }>
  /** Answers forwarded requests while the app runs. Returns an unsubscribe. */
  serve(handler: (r: LocalApiRequest) => Promise<LocalApiAnswer>): Promise<() => void>
}

/** The last backup of one project, and the last failure when it came after it. */
export interface BackupStatus {
  at?: string
  file?: string
  /** `folder`: the backup folder cannot be reached (an unplugged drive); `write`: anything else. */
  error?: 'folder' | 'write'
  /** The system's own words for the failure. */
  detail?: string
  errorAt?: string
}

export interface BackupState {
  enabled: boolean
  /** Copies kept per project, besides one a day for the month before. */
  keep: number
  /** Minutes between backups while a project is open. */
  every: number
  /** Where copies go, as the writer reads it. Empty when they stay in this browser tab. */
  folder: string
  /** True when the writer chose the folder; false for the app's own. */
  custom: boolean
  /** False when the folder cannot be reached now. */
  reachable: boolean
  /** By project id. */
  status: Record<string, BackupStatus>
}

export interface BackupCopy {
  /** What restore and read take. */
  file: string
  /** When it was made, ISO. */
  at: string
  size: number
}

/** One project's copies in the backup folder, newest first, even when the project is gone. */
export interface BackupSet {
  /** The project's own id, from its project.json. */
  project: string
  title: string
  /** The id Shiro opens it by, when the project is still on this computer. */
  projectId?: string
  copies: BackupCopy[]
}

export interface Backups {
  state(): Promise<BackupState>
  set(change: {
    enabled?: boolean
    keep?: number
    every?: number
    /** Back to the app's own folder. */
    defaultFolder?: boolean
  }): Promise<BackupState>
  /** Asks for the folder copies go in. Null when cancelled. */
  pickFolder(): Promise<BackupState | null>
  /** A project was opened: backed up now and every few minutes until it closes. */
  opened(id: string): void
  /** A project was closed: one last copy. */
  closed(id: string): void
  /** Backs up now; a project unchanged since its last copy keeps that copy. */
  now(id: string): Promise<BackupState>
  list(): Promise<BackupSet[]>
  /** Restores a copy as a new project, never over the old one. Resolves to its id. */
  restore(file: string): Promise<string>
  /** Restores a zip the writer picks. Null when cancelled. */
  restoreFile?(): Promise<string | null>
  /** Restores a zip held in memory (a decrypted cloud backup). */
  restoreBytes(name: string, data: Uint8Array): Promise<string>
  /** A copy's bytes, for the encrypted cloud backup. */
  read(file: string): Promise<Uint8Array>
  /** Calls back after each backup. Returns an unsubscribe. */
  onChange(cb: () => void): Promise<() => void>
}

/** A backup's time stamp ("2026-10-30 14.05.12", local time) as ISO. */
export function stampToIso(stamp: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2})\.(\d{2})\.(\d{2})$/.exec(stamp)
  if (!m) return new Date(0).toISOString()
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ]
  return new Date(y, mo - 1, d, h, mi, s).toISOString()
}

/** Whether the secrets can be read now without asking the writer (docs: keychain access). */
export type SecretAccess = 'ok' | 'needs-approval' | 'denied' | 'unavailable'
/** Where secrets are kept: the OS keychain, a plain file, or a development build's file. */
export type SecretStore = 'keychain' | 'file' | 'dev-file'
export interface SecretsStatus {
  store: SecretStore
  access: SecretAccess
  /** Saved names, with the last four characters of provider keys only. */
  items: Record<string, { saved: boolean; tail: string | null }>
}

/**
 * A secret exists but cannot be read or written now: macOS has to ask first, the writer said no,
 * or there is no usable keychain. Never the same as a missing key: nothing is cleared for it.
 */
export class SecretLockedError extends Error {
  readonly access: SecretAccess
  constructor(access: SecretAccess = 'needs-approval') {
    super(`Secrets are locked (${access})`)
    this.name = 'SecretLockedError'
    this.access = access
  }
}

export interface Secrets {
  /**
   * The system keeps these secrets for the app alone (the Mac's keychain, a phone's secure
   * storage). False in a browser, whose storage any script of the page can read.
   */
  readonly safe?: boolean
  /** `ask`: may explain and open the keychain first (a writer's action). Default false. */
  get(name: string, opts?: { ask?: boolean }): Promise<string | null>
  /** `ask` defaults to true; `tail` keeps the last four characters (provider keys only). */
  set(name: string, value: string, opts?: { ask?: boolean; tail?: boolean }): Promise<void>
  remove(name: string): Promise<void>
  // Optional. Without them a backend has no gate (phone, web, extension, memory).
  /** Saved names and whether they can be read, without reading values or asking. */
  status?(names: string[], tails?: string[]): Promise<SecretsStatus>
  /** The only call that may show the system's dialog. */
  unlock?(): Promise<SecretAccess>
  /** Moves every secret; `fresh` starts an empty file without touching the keychain. */
  move?(
    to: 'keychain' | 'file',
    names: string[],
    fresh?: boolean,
    tails?: string[],
  ): Promise<SecretAccess>
}

export interface Download {
  file: string
  /** Original Hugging Face source for resuming a model the writer added. */
  url?: string
  sha256?: string | null
  /** Bytes so far and in all. */
  done: number
  total: number
  state: 'running' | 'paused' | 'checking' | 'error'
  waiting?: boolean
  error?: string
}

export interface LocalModels {
  /** GGUF files in Shiro's models folder. */
  installed(): Promise<{ file: string; size: number }[]>
  /** Starts or resumes a download; the file is checked against sha256 when given. */
  download(url: string, file: string, sha256?: string): Promise<void>
  pause(file: string): Promise<void>
  cancel(file: string): Promise<void>
  remove(file: string): Promise<void>
  downloads(): Promise<Download[]>
  /** Copies a GGUF file the writer picks into the models folder. Null when cancelled. */
  addFile(): Promise<string | null>
  /** Starts the llama.cpp server with a model on port 8737; resolves once it answers. */
  start(file: string, context: number): Promise<number | void>
  /**
   * Starts the search server with the search model on port 8738, beside the chat server
   * (docs/search); resolves once it answers.
   */
  startSearch(file: string): Promise<void>
  stop(): Promise<void>
  /** The file the server runs, or null. */
  running(): Promise<string | null>
}

/** A series or universe folder, with its members in reading order. */
export interface WatchFrom {
  group?: 'series' | 'universe'
  sync?: boolean
  typed?: string[]
}

export interface GroupInfo {
  fs: VaultFs
  file: SeriesFile
  /** Books (and, in a universe, series) in reading order. `id` is set for books Shiro can open. */
  members: GroupMember[]
}

export interface GroupMember {
  id: string | null
  folder: string
  title: string
  kind: 'book' | 'series'
}

export const BackendKey: InjectionKey<Backend> = Symbol('backend')

export function useBackend(): Backend {
  const b = inject(BackendKey)
  if (!b) throw new Error('No backend provided')
  return b
}

/** Builds a summary for Home from an opened vault. */
export function summarize(vault: Vault, id = vault.project.id): ProjectSummary {
  const p = vault.project
  const pub = readPublish(p)
  const cover = pub.cover
  const penName = readBookPenName(pub.penName)?.id
  const translations = bookLanguages(p).map((l) => l.code)
  const settingUp = settingUpOf(p)
  return {
    id,
    title: p.title,
    type: typeOf(p),
    storage: 'local',
    language: p.language,
    series: p.series as ProjectSummary['series'],
    words: vault.words,
    updatedAt: (p.updatedAt as string | undefined) ?? p.createdAt ?? new Date(0).toISOString(),
    ...(cover ? { cover } : {}),
    ...(penName ? { penName } : {}),
    ...(translations.length ? { translations } : {}),
    ...(settingUp ? { settingUp: homeLine(settingUp) } : {}),
  }
}

/** What Home shows of a book being set up. */
export const homeLine = (s: SettingUp): NonNullable<ProjectSummary['settingUp']> => ({
  by: s.by,
  step: s.step,
  ...(s.label ? { label: s.label } : {}),
})

/** One share from another app, as the shell kept it. */
export interface SharedCapture {
  text?: string
  /** The page's title, when an app shares a link with one. */
  subject?: string
  url?: string
  files: { name: string; data: Uint8Array }[]
  /** When it was shared, ISO. */
  at?: string
}

/** What the medium widget shows: the tray's line for one day (desk/status.ts `trayText`). */
export interface WidgetToday {
  /** The writer's day it was counted for, `2026-11-15`. A widget shows nothing on another. */
  day: string
  /** `412 / 1,000 words · 9 days in a row`, in the app's language. */
  line: string
  at: string
  /** The numbers the line says, for the Today widget: the words, the day's goal (0: none), the run. */
  words?: number
  goal?: number
  run?: string
  /** What a sprint started from a widget needs; absent without a book to sprint in. */
  sprint?: {
    book: string
    minutes: number
    words: string
    paused: string
    break: string
    done: string
  }
}
