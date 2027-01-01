import { langOf } from '@shiro/core'
import {
  defaultSeries,
  newId,
  readBookPenName,
  bookLanguages,
  readPublish,
  settingUpOf,
  Vault,
  kindForFolder,
  typeOf,
  type CreateOptions,
  type SeriesFile,
  type ProjectSummary,
  type VaultEntry,
  type VaultFs,
} from '@shiro/core'
import {
  DictationFailure,
  stampToIso,
  type Backend,
  type Backups,
  type Desk,
  type DeskAction,
  type DeskCapture,
  type DeskSprint,
  type DeskState,
  type BackupSet,
  type BackupState,
  type GroupInfo,
  type GroupMember,
  type LocalApi,
  type LocalApiAnswer,
  type LocalApiRequest,
  type LocalApiState,
  type LocalModels,
  type DictationError,
  type NativeDictation,
  type NativeSpeech,
  SecretLockedError,
  type SecretAccess,
  type Secrets,
  type SecretsStatus,
  type Updates,
  type WatchFrom,
  withSecretGate,
  homeLine,
} from '@shiro/ui'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'

interface KnownVault {
  path: string
  openedAt: string
}

interface DictationEvent {
  session: number
  kind: 'partial' | 'final' | 'sound' | 'done'
  text?: string
  on?: boolean
}

const DICTATION_ERRORS: DictationError[] = ['denied', 'no-microphone', 'no-model', 'unavailable']

/**
 * Whisper in the shell (src-tauri/src/dictation.rs). Its words arrive as `dictation` events for
 * a session; the ones sent before `dictation_start` answers with the session's number wait.
 */
export function whisperDictation(call = invoke, on = listen): NativeDictation {
  return {
    kind: 'whisper',
    models: () => call<{ file: string; size: number }[]>('dictation_models'),
    async ready(_lang, model) {
      const have = await call<{ file: string }[]>('dictation_models')
      if (!model || !have.some((m) => m.file === model)) return 'download'
      return (await call<boolean>('dictation_microphone')) ? 'ready' : 'unavailable'
    },
    async start({ model, lang, prompt }, events) {
      let session: number | null = null
      const early: DictationEvent[] = []
      let done: (() => void) | null = null
      const handle = (e: DictationEvent) => {
        if (e.kind === 'partial') events.partial(e.text ?? '')
        else if (e.kind === 'final') events.final(e.text ?? '')
        else if (e.kind === 'sound') events.sound?.(!!e.on)
        else done?.()
      }
      const unlisten = await on<DictationEvent>('dictation', ({ payload }) => {
        if (session === null) early.push(payload)
        else if (payload.session === session) handle(payload)
      })
      try {
        session = await call<number>('dictation_start', { model: model ?? '', lang, prompt })
      } catch (e) {
        unlisten()
        const code = String(e).split(':')[0] as DictationError
        throw new DictationFailure(DICTATION_ERRORS.includes(code) ? code : 'failed')
      }
      for (const e of early) if (e.session === session) handle(e)
      return {
        async stop() {
          // The last words come before `done`; a shell that never says it is not waited for.
          const finished = new Promise<void>((resolve) => {
            done = resolve
            setTimeout(resolve, 15000)
          })
          await call('dictation_stop', { session }).catch(() => {})
          await finished
          unlisten()
        },
      }
    },
    // A voice memo's words, from its samples: raw bytes in the body, the rest in ASCII headers.
    async transcribe({ model, lang, prompt, pcm }) {
      if (!model) throw new DictationFailure('no-model')
      const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)
      try {
        return await call<string>('dictation_transcribe', bytes, {
          headers: {
            'x-model': encodeURIComponent(model),
            'x-lang': lang,
            'x-prompt': encodeURIComponent(prompt.slice(0, 500)),
          },
        })
      } catch (e) {
        const code = String(e).split(':')[0] as DictationError
        throw new DictationFailure(DICTATION_ERRORS.includes(code) ? code : 'failed')
      }
    },
  }
}

/** Short stable id for a vault path, so URLs do not carry the writer's folder names. */
export function pathId(path: string): string {
  let h = 0xcbf29ce484222325n
  for (const c of new TextEncoder().encode(path)) {
    h ^= BigInt(c)
    h = (h * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return h.toString(36)
}

/** Device-only files, at the book's root or in a book inside a series' folder. */
const CACHE = /(^|\/)\.shiro\/cache(\/|$)/

/** `path` relative to `root`, with forward slashes; null when it is not inside it. */
function relativeTo(root: string, path: string): string | null {
  const r = root.replace(/\\/g, '/').replace(/\/+$/, '')
  const p = path.replace(/\\/g, '/').replace(/\/+$/, '')
  return p.startsWith(`${r}/`) ? p.slice(r.length + 1) : null
}

/** Shiro's own writes come back from the watcher; this long after a write they are ignored. */
const ECHO_MS = 2000

/**
 * A vault folder on this computer, through the Rust commands. Every call names the vault root,
 * which Rust checks against the folders the writer opened or created.
 */
class TauriFs implements VaultFs {
  readonly recent = new Map<string, number>()
  constructor(readonly root: string) {}

  private mark(...paths: string[]) {
    const now = Date.now()
    for (const p of paths) this.recent.set(p, now)
  }
  /** True when a watcher event for `path` is most likely our own write. */
  isEcho(path: string): boolean {
    const at = this.recent.get(path)
    return at !== undefined && Date.now() - at < ECHO_MS
  }

  list(dir: string) {
    return invoke<VaultEntry[]>('vault_list', { rootPath: this.root, dir })
  }
  read(path: string) {
    return invoke<string>('vault_read', { rootPath: this.root, path })
  }
  async write(path: string, text: string) {
    this.mark(path)
    await invoke('vault_write', { rootPath: this.root, path, text })
    this.mark(path)
  }
  exists(path: string) {
    return invoke<boolean>('vault_exists', { rootPath: this.root, path })
  }
  async mkdir(path: string) {
    this.mark(path)
    await invoke('vault_mkdir', { rootPath: this.root, path })
  }
  async rename(from: string, to: string) {
    this.mark(from, to)
    await invoke('vault_rename', { rootPath: this.root, from, to })
    this.mark(from, to)
  }
  async remove(path: string) {
    this.mark(path)
    await invoke('vault_remove', { rootPath: this.root, path })
  }
  async readBytes(path: string) {
    const buf = await invoke<ArrayBuffer>('vault_read_bytes', { rootPath: this.root, path })
    return new Uint8Array(buf)
  }
  async writeBytes(path: string, data: Uint8Array) {
    this.mark(path)
    // Raw bytes go in the body; the names travel in headers, which must be ASCII.
    await invoke('vault_write_bytes', data, {
      headers: { 'x-root': encodeURIComponent(this.root), 'x-path': encodeURIComponent(path) },
    })
    this.mark(path)
  }
}

/** Joins a folder name to a path with that path's own separator. */
/** A key for an outside agent: shown to the writer once, kept by the app only as a hash. */
function agentToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `shiro_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`
}

function join(dir: string, name: string) {
  const sep = dir.includes('\\') && !dir.includes('/') ? '\\' : '/'
  return `${dir.replace(/[\\/]+$/, '')}${sep}${name}`
}

/** The last segment of a path, with either separator. */
function leaf(path: string) {
  return (
    path
      .replace(/[\\/]+$/, '')
      .split(/[\\/]/)
      .pop() ?? path
  )
}

/** Projects are vault folders on this computer. Nothing here talks to the network. */
export class TauriBackend implements Backend {
  readonly kind = 'desktop' as const
  readonly opensOffline = true
  /** Set at start on the systems where the app updates itself (main.ts, updates.ts). */
  updates?: Updates
  private paths = new Map<string, string>()
  private fss = new Map<string, TauriFs>()

  private now() {
    return new Date().toISOString()
  }

  async list(): Promise<ProjectSummary[]> {
    const known = await invoke<KnownVault[]>('projects_list')
    known.sort((a, b) => b.openedAt.localeCompare(a.openedAt))
    return Promise.all(
      known.map(async (k) => {
        const id = pathId(k.path)
        this.paths.set(id, k.path)
        return this.summary(id, k)
      }),
    )
  }

  /** Reads only project.json and the summary cache, so Home stays fast with large vaults. */
  private async summary(id: string, k: KnownVault): Promise<ProjectSummary> {
    const fs = await this.fs(id)
    const base: ProjectSummary = {
      id,
      title: leaf(k.path),
      type: 'novel',
      storage: 'local',
      language: 'en',
      words: 0,
      updatedAt: k.openedAt,
    }
    try {
      if (!(await fs.exists('.shiro/project.json'))) return base
      const p = JSON.parse(await fs.read('.shiro/project.json')) as Record<string, unknown>
      const cache = await Vault.readSummary(fs)
      const pub = readPublish(p)
      const cover = pub.cover
      const penName = readBookPenName(pub.penName)?.id
      const translations = bookLanguages(p).map((l) => l.code)
      const settingUp = settingUpOf(p)
      return {
        ...base,
        title: typeof p.title === 'string' ? p.title : base.title,
        type: typeOf(p),
        language: langOf(typeof p.language === 'string' ? p.language : undefined),
        series: await this.seriesOf(id),
        words: cache?.words ?? 0,
        updatedAt: cache?.updatedAt ?? k.openedAt,
        // A Carnet's card counts pages (docs/specs/2026-12-06-carnet.md).
        ...(typeof cache?.pages === 'number' ? { pages: cache.pages } : {}),
        ...(cache?.lastPage ? { lastPage: cache.lastPage } : {}),
        ...(typeof cover === 'string' && cover ? { cover } : {}),
        ...(penName ? { penName } : {}),
        ...(translations.length ? { translations } : {}),
        ...(settingUp ? { settingUp: homeLine(settingUp) } : {}),
      }
    } catch {
      return base
    }
  }

  private async seriesOf(id: string): Promise<ProjectSummary['series']> {
    const groups = await this.groups(id).catch(() => [])
    const series = groups.find((g) => g.file.level === 'series')
    if (!series) return undefined
    const universe = groups.find((g) => g.file.level === 'universe')
    const books = series.members.filter((m) => m.kind === 'book')
    return {
      name: series.file.name,
      index: books.findIndex((m) => m.id === id) + 1,
      total: books.length,
      ...(universe ? { universe: universe.file.name } : {}),
    }
  }

  private fsAt(path: string): TauriFs {
    let fs = this.fss.get(path)
    if (!fs) this.fss.set(path, (fs = new TauriFs(path)))
    return fs
  }

  private async groupAt(path: string): Promise<GroupInfo> {
    const fs = this.fsAt(path)
    const file = JSON.parse(await fs.read('.shiro/series.json')) as SeriesFile
    const members: GroupMember[] = []
    for (const item of file.items) {
      const at = join(path, item.folder)
      const sub = this.fsAt(at)
      if (item.kind === 'series' || (await sub.exists('.shiro/series.json').catch(() => false))) {
        members.push({ id: null, folder: item.folder, title: item.title, kind: 'series' })
        continue
      }
      const id = pathId(at)
      this.paths.set(id, at)
      let title = item.title
      try {
        const p = JSON.parse(await sub.read('.shiro/project.json')) as { title?: string }
        if (p.title) title = p.title
      } catch {
        // A book listed in the series but not on disk yet keeps its listed title.
      }
      members.push({ id, folder: item.folder, title, kind: 'book' })
    }
    return { fs, file, members }
  }

  async groups(id: string): Promise<GroupInfo[]> {
    const root = this.paths.get(id)
    if (!root) return []
    const paths = await invoke<string[]>('series_of', { rootPath: root })
    return Promise.all(paths.map((p) => this.groupAt(p)))
  }

  async startSeries(id: string, name: string): Promise<string> {
    const root = this.paths.get(id)
    if (!root) throw new Error(`Unknown project ${id}`)
    const folder = leaf(root)
    const project = JSON.parse(await (await this.fs(id)).read('.shiro/project.json')) as {
      title?: string
    }
    const file: SeriesFile = {
      ...defaultSeries(name),
      id: newId(),
      items: [{ folder, title: project.title ?? folder, kind: 'book' }],
    }
    const moved = await invoke<string>('series_create', {
      rootPath: root,
      name,
      seriesJson: `${JSON.stringify(file, null, 2)}\n`,
      now: this.now(),
    })
    this.fss.delete(root)
    const next = pathId(moved)
    this.paths.set(next, moved)
    return next
  }

  async joinSeries(group: GroupInfo, id: string, folder: string): Promise<string> {
    const root = this.paths.get(id)
    if (!root) throw new Error(`Unknown project ${id}`)
    const groupPath = (group.fs as TauriFs).root
    const project = JSON.parse(await (await this.fs(id)).read('.shiro/project.json')) as {
      title?: string
    }
    // Rust moves the folder (a free name beside `folder` on a clash) and drops what the merge
    // copied up; the series file is written here, as for a new book.
    const moved = await invoke<string>('series_join', {
      groupPath,
      rootPath: root,
      folder,
      now: this.now(),
    })
    this.fss.delete(root)
    this.paths.delete(id)
    const next = pathId(moved)
    this.paths.set(next, moved)
    const file = JSON.parse(await group.fs.read('.shiro/series.json')) as SeriesFile
    file.items = [
      ...file.items,
      { folder: leaf(moved), title: project.title ?? leaf(moved), kind: 'book' },
    ]
    await group.fs.write('.shiro/series.json', `${JSON.stringify(file, null, 2)}\n`)
    return next
  }

  async addBook(
    group: GroupInfo,
    opts: CreateOptions & { fill?: (fs: VaultFs) => Promise<unknown> },
  ): Promise<string> {
    const groupPath = (group.fs as TauriFs).root
    const path = await invoke<string>('series_add_book', {
      groupPath,
      title: opts.title,
      now: this.now(),
    })
    const id = pathId(path)
    this.paths.set(id, path)
    if (opts.fill) await opts.fill(await this.fs(id))
    else await Vault.create(await this.fs(id), opts)
    const file: SeriesFile = {
      ...group.file,
      items: [...group.file.items, { folder: leaf(path), title: opts.title, kind: 'book' }],
    }
    await group.fs.write('.shiro/series.json', `${JSON.stringify(file, null, 2)}\n`)
    return id
  }

  async fs(id: string): Promise<TauriFs> {
    const root = this.paths.get(id)
    if (!root) throw new Error(`Unknown project ${id}`)
    return this.fsAt(root)
  }

  async create(opts: Parameters<Backend['create']>[0]) {
    const path = await invoke<string | null>('projects_create_folder', {
      name: opts.title,
      choose: !!opts.chooseLocation,
      now: this.now(),
    })
    if (!path) return null
    const id = pathId(path)
    this.paths.set(id, path)
    if (opts.fill) await opts.fill(await this.fs(id))
    else await Vault.create(await this.fs(id), opts)
    return id
  }

  newProjectLocation(title: string) {
    return invoke<string>('projects_new_location', { name: title })
  }

  pickNewProjectLocation() {
    return invoke<boolean>('projects_pick_new_location')
  }

  async pickImport(kind: 'folder' | 'file') {
    const picked = await invoke<{ token: string; name: string; files: string[] } | null>(
      'import_pick',
      { kind },
    )
    if (!picked) return null
    return {
      name: picked.name,
      files: picked.files,
      read: async (path: string) =>
        new Uint8Array(await invoke<ArrayBuffer>('import_read', { token: picked.token, path })),
      done: () => void invoke('import_done', { token: picked.token }),
    }
  }

  async saveFile(name: string, data: Uint8Array) {
    return invoke<string | null>('export_save', data, {
      headers: { 'x-name': encodeURIComponent(name) },
    })
  }

  keepAwake(on: boolean) {
    return invoke<boolean>('keep_awake', { on })
  }

  async notify(title: string, body: string) {
    await invoke('notify', { title, body })
  }

  async saveFolder(name: string, files: Record<string, string>) {
    return invoke<string | null>('export_folder', { name, files })
  }

  async openFolder(choose?: (guess: 'carnet' | 'book') => Promise<'carnet' | 'book' | null>) {
    const path = await invoke<string | null>('projects_open_folder', { now: this.now() })
    if (!path) return null
    const id = pathId(path)
    this.paths.set(id, path)
    // Not a Shiro project yet: a Carnet or a book, asked once and written to project.json.
    const fs = await this.fs(id)
    if (choose && !(await fs.exists('.shiro/project.json'))) {
      const kind = await choose(await kindForFolder(fs))
      if (!kind) {
        await this.forget(id)
        return null
      }
      await Vault.open(fs, leaf(path), { kind })
    }
    return id
  }

  async touch(id: string) {
    const path = this.paths.get(id)
    if (path) await invoke('projects_touch', { path, now: this.now() })
  }

  /**
   * Watches the book's folder and, when it is in a series or a universe, that folder too
   * (docs/analysis section 10.1). Shiro's own writes are dropped; `.shiro/` paths it did not
   * write are reported (`.shiro/cache/` never is).
   */
  async watch(id: string, onChange: (paths: string[], from?: WatchFrom) => void) {
    const root = this.paths.get(id)
    if (!root) return () => {}
    const fs = await this.fs(id)
    const groups = await invoke<string[]>('series_of', { rootPath: root }).catch(
      () => [] as string[],
    )
    const levels = new Map<string, 'series' | 'universe'>()
    for (const g of groups) {
      try {
        const file = JSON.parse(await this.fsAt(g).read('.shiro/series.json')) as SeriesFile
        levels.set(g, file.level === 'universe' ? 'universe' : 'series')
      } catch {
        levels.set(g, 'series')
      }
    }
    const stop = await listen<{ root: string; paths: string[] }>('vault-changed', (e) => {
      if (e.payload.root === root) {
        const outside = e.payload.paths.filter((p) => !fs.isEcho(p) && !CACHE.test(p))
        if (outside.length) onChange(outside)
        return
      }
      const level = levels.get(e.payload.root)
      if (!level) return
      // The book's own files come from its own watcher; the rest of the group's folder here.
      const gfs = this.fsAt(e.payload.root)
      const inBook = relativeTo(e.payload.root, root)
      const outside = e.payload.paths.filter(
        (p) =>
          !gfs.isEcho(p) &&
          !CACHE.test(p) &&
          !(inBook !== null && (p === inBook || p.startsWith(`${inBook}/`))),
      )
      if (outside.length) onChange(outside, { group: level })
    })
    await invoke('vault_watch', { rootPath: root })
    for (const g of groups) await invoke('vault_watch', { rootPath: g }).catch(() => {})
    return () => {
      stop()
      void invoke('vault_unwatch', { rootPath: root })
      for (const g of groups) void invoke('vault_unwatch', { rootPath: g })
    }
  }

  location(id: string) {
    return this.paths.get(id)
  }

  /**
   * Keys live in the OS keychain (one item on macOS, Credential Manager, Secret Service) or, when
   * the writer chose it, a plain file. The gate explains before macOS asks (secrets/gate.ts).
   */
  readonly secrets: Secrets = withSecretGate(tauriSecrets())

  hardware() {
    return invoke<{
      machine: string
      memory: number
      availableBytes: number
      appleSilicon: boolean
    }>('hardware')
  }

  /** A page for a clip, fetched in Rust: the webview's fetch is stopped by CORS. */
  async getPage(url: string) {
    const buf = new Uint8Array(await invoke<ArrayBuffer>('page_get', { url }))
    const n = new DataView(buf.buffer, buf.byteOffset).getUint32(0)
    const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + n))) as {
      url: string
      type: string
    }
    return { ...head, data: buf.slice(4 + n) }
  }

  /** Downloads and the llama.cpp server run in Rust; nothing starts unless the writer asks. */
  /** Forgets the project in Shiro's list; its folder stays on disk. */
  async forget(id: string) {
    const path = this.paths.get(id)
    if (path) await invoke('projects_forget', { path })
    this.paths.delete(id)
  }

  /** Shows a file or folder of a project in Finder or Explorer. */
  async reveal(id: string, path: string) {
    const rootPath = this.paths.get(id)
    if (rootPath) await invoke('vault_reveal', { rootPath, path })
  }

  openExternal(url: string) {
    // What is not a web page or a mail address is refused by the shell: nothing opens.
    void invoke('open_url', { url }).catch(() => undefined)
  }

  /** The Shiro Cloud place open here, for Handoff to the writer's iPhone or iPad (handoff.rs). */
  handoff(place: { title: string; url: string } | null) {
    void invoke('handoff_set', place ? { ...place } : {}).catch(() => {})
  }

  /** Another window: Rust builds it, so each window gets the same size and the app's policy. */
  async openWindow(route: string) {
    await invoke('window_open', { route })
  }

  /** Closes this window; its close request saves every open scene first (main.ts). */
  async closeWindow() {
    await getCurrentWebviewWindow().close()
  }

  readonly localApi: LocalApi = {
    get: () => invoke<LocalApiState>('local_api_get'),
    set: (enabled, port) => invoke<LocalApiState>('local_api_set', { enabled, port }),
    async addClient(name, tool) {
      const token = agentToken()
      const state = await invoke<LocalApiState>('local_api_add_client', {
        id: newId(),
        name,
        token,
        now: new Date().toISOString(),
        tool: tool ?? null,
      })
      return { state, token }
    },
    updateClient: (id, change) =>
      invoke<LocalApiState>('local_api_update_client', { id, ...change }),
    async newKey(id) {
      const token = agentToken()
      const state = await invoke<LocalApiState>('local_api_update_client', { id, token })
      return { state, token }
    },
    // Rust sends each request to one window, so with several windows open it is answered once.
    async serve(handler) {
      const here = getCurrentWebviewWindow()
      return here.listen<LocalApiRequest & { id: number }>('local-api-request', (e) => {
        const { id, ...req } = e.payload
        void handler(req)
          .catch((err: Error): LocalApiAnswer => ({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({ error: err.message }),
          }))
          .then((response) => invoke('local_api_respond', { id, response }))
      })
    },
  }

  private backupView(raw: BackupState): BackupState {
    const status: BackupState['status'] = {}
    for (const [path, st] of Object.entries(raw.status)) status[pathId(path)] = st
    return { ...raw, status }
  }

  private restored(path: string) {
    const id = pathId(path)
    this.paths.set(id, path)
    return id
  }

  /**
   * Rust zips each open project on open, on close and every few minutes, into the folder the
   * writer chose, and keeps the newest copies; it also backs up open projects when the app quits.
   */
  readonly backups: Backups = {
    state: async () => this.backupView(await invoke<BackupState>('backup_state')),
    set: async (c) =>
      this.backupView(
        await invoke<BackupState>('backup_set', {
          enabled: c.enabled,
          keep: c.keep,
          every: c.every,
          defaultFolder: c.defaultFolder,
        }),
      ),
    pickFolder: async () => {
      const s = await invoke<BackupState | null>('backup_pick_folder')
      return s && this.backupView(s)
    },
    opened: (id) => {
      const root = this.paths.get(id)
      if (root) void invoke('backup_opened', { rootPath: root }).catch(() => {})
    },
    closed: (id) => {
      const root = this.paths.get(id)
      if (root) void invoke('backup_closed', { rootPath: root }).catch(() => {})
    },
    now: async (id) => {
      const root = this.paths.get(id)
      if (!root) throw new Error(`Unknown project ${id}`)
      return this.backupView(await invoke<BackupState>('backup_now', { rootPath: root }))
    },
    list: async () => {
      const sets = await invoke<
        {
          project: string
          title: string
          vault: string
          copies: { file: string; stamp: string; size: number }[]
        }[]
      >('backup_list')
      return sets.map((s): BackupSet => ({
        project: s.project,
        title: s.title,
        ...(this.paths.has(pathId(s.vault)) ? { projectId: pathId(s.vault) } : {}),
        copies: s.copies.map((c) => ({ file: c.file, at: stampToIso(c.stamp), size: c.size })),
      }))
    },
    restore: async (file) =>
      this.restored(await invoke<string>('backup_restore', { file, now: this.now() })),
    restoreFile: async () => {
      const path = await invoke<string | null>('backup_restore_pick', { now: this.now() })
      return path && this.restored(path)
    },
    restoreBytes: async (name, data) =>
      this.restored(
        await invoke<string>('backup_restore_bytes', data, {
          headers: { 'x-name': encodeURIComponent(name), 'x-now': encodeURIComponent(this.now()) },
        }),
      ),
    read: async (file) => new Uint8Array(await invoke<ArrayBuffer>('backup_read', { file })),
    onChange: async (cb) => listen('backups-changed', () => cb()),
  }

  /** The writing desk (src-tauri/src/desk.rs): the system shortcut, the tray, the two small windows. */
  readonly desk: Desk = tauriDesk()

  /** HTML panels load from the app's panel scheme, with a policy of their own. */
  async panelUrl(html: string) {
    const token = await invoke<string>('panel_page', { html })
    // Windows and Android serve custom schemes as http://<scheme>.localhost.
    const windows = /Windows|Android/.test(navigator.userAgent)
    return {
      url: windows ? `http://shiro-panel.localhost/${token}` : `shiro-panel://localhost/${token}`,
      release: () => void invoke('panel_release', { token }),
    }
  }

  /** Read aloud through the system's synthesizer, where the webview has no voices (Linux). */
  readonly speech: NativeSpeech = {
    voices: () => invoke<{ id: string; name: string; lang: string }[]>('speech_voices'),
    speak: (text, voice, rate) => invoke<void>('speech_speak', { text, voice, rate }),
    stop: () => invoke<void>('speech_stop'),
  }

  /** Dictation with Whisper on this computer: models from the models folder, the system's mic. */
  readonly dictation: NativeDictation = whisperDictation()

  /** The plugin library lives in the app's data folder, not in the webview's storage. */
  readonly appData = {
    read: (name: string) => invoke<string | null>('app_data_read', { name }),
    write: (name: string, text: string) => invoke<void>('app_data_write', { name, text }),
  }

  /** Connectors run as a local command (plugins spec section 8): JSON-RPC lines over stdio. */
  readonly mcpProcess = {
    async spawn(command: string, args: string[]) {
      const listeners = new Set<(line: string) => void>()
      let id = -1
      const early: string[] = []
      const off = await listen<{ id: number; line: string }>('mcp-line', (e) => {
        if (id === -1) early.push(JSON.stringify(e.payload))
        else if (e.payload.id === id) listeners.forEach((l) => l(e.payload.line))
      })
      try {
        id = await invoke<number>('mcp_spawn', { commandLine: command, args })
      } catch (err) {
        off()
        throw err
      }
      return {
        write: (line: string) => void invoke('mcp_send', { id, line }).catch(() => {}),
        onLine(cb: (line: string) => void) {
          listeners.add(cb)
          // Lines that came while the process was starting.
          for (const raw of early.splice(0)) {
            const p = JSON.parse(raw) as { id: number; line: string }
            if (p.id === id) cb(p.line)
          }
          return () => listeners.delete(cb)
        },
        close() {
          off()
          void invoke('mcp_kill', { id })
        },
      }
    },
  }

  /** A connector's sign-in: the system browser, back to a loopback address on this computer. */
  readonly oauth = {
    async start() {
      let resolve!: (q: Record<string, string>) => void
      const result = new Promise<Record<string, string>>((r) => (resolve = r))
      let port = 0
      let listening = true
      const stop = () => {
        if (listening) unlisten()
        listening = false
      }
      const unlisten = await listen<{ port: number; query: Record<string, string> }>(
        'oauth-callback',
        (e) => {
          if (e.payload.port !== port) return
          stop()
          resolve(e.payload.query)
        },
      )
      port = await invoke<number>('oauth_listen')
      return {
        redirect: `http://127.0.0.1:${port}/callback`,
        open: (url: string) => void invoke('open_auth_page', { url }),
        result,
        // The shell's listener gives up by itself after five minutes; this one stops at once.
        cancel: stop,
      }
    },
  }

  readonly local: LocalModels = {
    installed: () => invoke('models_installed'),
    download: (url, file, sha256) => invoke('models_download', { url, file, sha256 }),
    pause: (file) => invoke('models_pause', { file }),
    cancel: (file) => invoke('models_cancel', { file }),
    remove: (file) => invoke('models_remove', { file }),
    downloads: () => invoke('models_downloads'),
    addFile: () => invoke('models_add_file'),
    start: (file, context) => invoke<number>('models_start', { file, context }),
    startSearch: (file) => invoke('models_search_start', { file }),
    stop: () => invoke('models_stop'),
    running: () => invoke('models_running'),
  }
}

/**
 * The desk's commands and events (src-tauri/src/desk.rs). A book is named by the client's own id
 * for it, which every window of the app shares; the shell only passes it on.
 */
export function tauriDesk(call: typeof invoke = invoke, on: typeof listen = listen): Desk {
  const heard = (event: string, cb: () => void) => on(event, () => cb())
  return {
    get: () => call<DeskState>('desk_get'),
    async set(patch) {
      try {
        return await call<DeskState>('desk_set', { patch })
      } catch (e) {
        // The shell says why keys cannot be a shortcut with a code: `bare`, `reserved`, `invalid`.
        throw new Error(String(e), { cause: e })
      }
    },
    onChange: (cb) => heard('desk-changed', cb),
    showCapture: (o) => call('desk_capture_show', { voice: !!o?.voice, text: o?.text ?? null }),
    hideCapture: () => call('desk_capture_hide'),
    takeCapture: () => call<DeskCapture>('desk_capture_take'),
    onCapture: (cb) => heard('desk-capture', cb),
    onCaptureHidden: (cb) => heard('desk-capture-hidden', cb),
    onVoice: (cb) => on<'toggle' | 'release'>('desk-voice', (e) => cb(e.payload)),
    onCaptureUrl: (cb) => on<string>('desk-capture-url', (e) => cb(e.payload)),
    dictationLive: () => call<boolean>('dictation_live'),
    project: (id) => void call('desk_project', { project: id }).catch(() => {}),
    tray: (text) => void call('desk_tray', { text }).catch(() => {}),
    sprint: (sprint) => void call('desk_sprint', { sprint }).catch(() => {}),
    sprintNow: () => call<DeskSprint | null>('desk_sprint_now'),
    onSprint: (cb) => on<DeskSprint | null>('desk-sprint', (e) => cb(e.payload)),
    takeAction: () => call<DeskAction | null>('desk_action_take'),
    onAction: (cb) => heard('desk-action', cb),
    open: (action) => call('desk_open', { action: action ?? null }),
  }
}

/** The secret commands (src-tauri/src/secrets.rs), their error strings made into errors. */
export function tauriSecrets(call: typeof invoke = invoke): Secrets {
  const run = async <T>(cmd: string, args: Record<string, unknown>): Promise<T> => {
    try {
      return await call<T>(cmd, args)
    } catch (e) {
      throw secretError(e)
    }
  }
  return {
    safe: true,
    get: (name) => run<string | null>('secret_get', { name }),
    set: (name, value, opts) =>
      run('secret_set', {
        name,
        value,
        tail: opts?.tail ?? false,
        background: opts?.ask === false,
      }),
    remove: (name) => run('secret_remove', { name }),
    status: (names, tails = []) => run<SecretsStatus>('secret_status', { names, tails }),
    unlock: () => run<SecretAccess>('secret_unlock', {}),
    move: (to, names, fresh = false, tails = []) =>
      run<SecretAccess>('secret_move', { to, names, fresh, tails }),
  }
}

/** "secrets:needs-approval", "secrets:denied" and "secrets:unavailable:…" from Rust. */
export function secretError(e: unknown): unknown {
  const text = typeof e === 'string' ? e : e instanceof Error ? e.message : ''
  if (text === 'secrets:needs-approval') return new SecretLockedError('needs-approval')
  if (text === 'secrets:denied') return new SecretLockedError('denied')
  if (text.startsWith('secrets:unavailable')) return new SecretLockedError('unavailable')
  return e
}
