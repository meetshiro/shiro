import {
  defaultSeries,
  KINDS_DIR,
  MemoryFs,
  newId,
  Vault,
  vaultZip,
  type AgentRole,
  type CreateOptions,
  type ProjectSummary,
  type SeriesFile,
  type VaultFs,
} from '@shiro/core'
import { unzipSync } from 'fflate'
import {
  summarize,
  type BackupCopy,
  type Backend,
  type Backups,
  type BackupSet,
  type BackupState,
  type GroupInfo,
  type GroupMember,
  type LocalApi,
  type LocalApiAnswer,
  type LocalApiRequest,
  type LocalApiState,
  type Secrets,
  type WatchFrom,
} from './types'
import { sampleVault } from './sample'
import { drownedBell, longShift, lowWater, SAMPLE_MEDIA, tideKeepers } from './sample-world'

interface Group {
  fs: MemoryFs
  /** Member ids in reading order: project ids, or group ids inside a universe. */
  members: string[]
  parent?: string
}

export interface MemorySeed {
  projects: Record<string, Record<string, string>>
  groups?: Record<string, { files: Record<string, string>; members: string[]; parent?: string }>
  /** Binary files, by project or group id. */
  media?: Record<string, Record<string, Uint8Array>>
}

export function sampleSeed(): MemorySeed {
  return {
    projects: {
      sample: sampleVault(),
      'drowned-bell': drownedBell(),
      'low-water': lowWater(),
      'long-shift': longShift(),
    },
    groups: {
      'tide-keepers': {
        files: tideKeepers(),
        members: ['drowned-bell', 'sample', 'low-water'],
      },
    },
    media: { 'tide-keepers': SAMPLE_MEDIA },
  }
}

/**
 * Backups for the browser preview and its tests: the same rules as on desktop (a copy on open, on
 * close and every few minutes, only when something changed, the newest kept), with the copies in
 * memory instead of a folder.
 */
export class MemoryBackups implements Backups {
  private settings = { enabled: true, keep: 20, every: 15 }
  private status: BackupState['status'] = {}
  private sets = new Map<string, BackupSet & { data: Map<string, Uint8Array> }>()
  private prints = new Map<string, string>()
  private timers = new Map<string, ReturnType<typeof setInterval>>()
  private listeners = new Set<() => void>()
  private count = 0

  constructor(private backend: MemoryBackend) {}

  private view(): BackupState {
    return {
      ...this.settings,
      folder: '',
      custom: false,
      reachable: true,
      status: structuredClone(this.status),
    }
  }
  async state() {
    return this.view()
  }
  async set(change: Parameters<Backups['set']>[0]) {
    if (change.enabled !== undefined) this.settings.enabled = change.enabled
    if (change.keep) this.settings.keep = Math.min(500, Math.max(1, change.keep))
    if (change.every) this.settings.every = Math.min(1440, Math.max(1, change.every))
    return this.view()
  }
  async pickFolder() {
    return null
  }
  opened(id: string) {
    void this.now(id)
    clearInterval(this.timers.get(id))
    this.timers.set(
      id,
      setInterval(() => void this.now(id), this.settings.every * 60_000),
    )
  }
  closed(id: string) {
    clearInterval(this.timers.get(id))
    this.timers.delete(id)
    void this.now(id)
  }
  /**
   * A copy that cannot be made (a file trashed or renamed while it is read) is told in the
   * project's status, as on desktop, and the last good copy stays: `opened`, `closed` and the
   * timer call this with nobody waiting for the answer.
   */
  async now(id: string) {
    try {
      return await this.copy(id)
    } catch (e) {
      this.status[id] = {
        ...this.status[id],
        error: 'write',
        detail: e instanceof Error ? e.message : String(e),
        errorAt: new Date().toISOString(),
      }
      this.listeners.forEach((l) => l())
      return this.view()
    }
  }
  private async copy(id: string) {
    if (!this.settings.enabled) return this.view()
    const fs = (await this.backend.fs(id).catch(() => null)) as MemoryFs | null
    if (!fs) return this.view()
    const print = [...fs.files].map(([p, f]) => `${p}\0${f.mtime}`).join('\n')
    if (this.prints.get(id) === print && this.status[id]?.file) return this.view()
    const project = JSON.parse(await fs.read('.shiro/project.json')) as {
      id?: string
      title: string
    }
    const key = project.id ?? id
    let set = this.sets.get(key)
    if (!set) this.sets.set(key, (set = { project: key, title: '', copies: [], data: new Map() }))
    set.title = project.title
    set.projectId = id
    const at = new Date().toISOString()
    const file = `memory:${key}:${++this.count}`
    set.data.set(file, await vaultZip(fs, project.title))
    set.copies.unshift({ file, at, size: set.data.get(file)!.length })
    for (const old of set.copies.splice(this.settings.keep)) set.data.delete(old.file)
    this.prints.set(id, print)
    this.status[id] = { at, file }
    this.listeners.forEach((l) => l())
    return this.view()
  }
  async list(): Promise<BackupSet[]> {
    return [...this.sets.values()].map(({ data: _, ...s }) => ({
      ...s,
      copies: s.copies.map((c: BackupCopy) => ({ ...c })),
    }))
  }
  async read(file: string) {
    for (const s of this.sets.values()) {
      const d = s.data.get(file)
      if (d) return d
    }
    throw new Error("Not one of Shiro's backups")
  }
  async restore(file: string) {
    return this.restoreBytes('Restored', await this.read(file))
  }
  async restoreBytes(_name: string, data: Uint8Array) {
    const entries = Object.entries(unzipSync(data)).filter(([p]) => !p.endsWith('/'))
    const tops = new Set(entries.map(([p]) => p.split('/')[0]))
    const strip = tops.size === 1 && entries.every(([p]) => p.includes('/'))
    const fs = new MemoryFs()
    for (const [p, bytes] of entries) {
      const rel = strip ? p.slice(p.indexOf('/') + 1) : p
      let text: string | null = null
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        // Not text: an image or other media.
      }
      if (text === null) await fs.writeBytes(rel, bytes)
      else await fs.write(rel, text)
    }
    return this.backend.adopt(fs)
  }
  async onChange(cb: () => void) {
    this.listeners.add(cb)
    return () => void this.listeners.delete(cb)
  }
}

/**
 * Projects held in memory only. Used by the browser build until cloud projects arrive (the web
 * app never stores projects in the browser) and by tests. Starts with the sample projects.
 */
/**
 * The local server without a port, for the browser preview and its tests: the same settings and
 * handler as on desktop, with `request` standing in for an agent on this computer.
 */
export class MemoryLocalApi implements LocalApi {
  private state: LocalApiState = { enabled: false, port: 7341, running: false, clients: [] }
  private tokens = new Map<string, string>()
  private handler: ((r: LocalApiRequest) => Promise<LocalApiAnswer>) | null = null

  private view(): LocalApiState {
    return { ...this.state, clients: this.state.clients.map((c) => ({ ...c })) }
  }
  async get() {
    return this.view()
  }
  async set(enabled: boolean, port?: number) {
    this.state = { ...this.state, enabled, running: enabled, port: port ?? this.state.port }
    return this.view()
  }
  async addClient(name: string, tool?: string) {
    const id = newId()
    const token = `shiro_${newId()}${newId()}`.toLowerCase()
    this.tokens.set(token, id)
    this.state.clients.push({
      id,
      name,
      role: 'edit',
      createdAt: new Date().toISOString(),
      ...(tool ? { tool } : {}),
    })
    return { state: this.view(), token }
  }
  async updateClient(id: string, change: { role?: AgentRole; name?: string; remove?: boolean }) {
    if (change.remove) this.state.clients = this.state.clients.filter((c) => c.id !== id)
    else
      this.state.clients = this.state.clients.map((c) =>
        c.id !== id
          ? c
          : {
              ...c,
              ...(change.role ? { role: change.role } : {}),
              ...(change.name?.trim() ? { name: change.name.trim().slice(0, 60) } : {}),
            },
      )
    return this.view()
  }
  async newKey(id: string) {
    for (const [t, c] of this.tokens) if (c === id) this.tokens.delete(t)
    const token = `shiro_${newId()}${newId()}`.toLowerCase()
    this.tokens.set(token, id)
    this.state.clients = this.state.clients.map((c) =>
      c.id === id ? { ...c, lastUsedAt: undefined } : c,
    )
    return { state: this.view(), token }
  }
  async serve(handler: (r: LocalApiRequest) => Promise<LocalApiAnswer>) {
    this.handler = handler
    return () => (this.handler = null)
  }
  /** What the desktop server does with a request: check the token, then forward. */
  async request(token: string, r: Omit<LocalApiRequest, 'client'>): Promise<LocalApiAnswer> {
    const id = this.tokens.get(token)
    const client = this.state.clients.find((c) => c.id === id)
    if (!this.state.enabled || !this.handler)
      return { status: 503, contentType: 'application/json', body: '{"error":"off"}' }
    if (!client) return { status: 401, contentType: 'application/json', body: '{"error":"token"}' }
    client.lastUsedAt = new Date().toISOString()
    return this.handler({ ...r, client: { id: client.id, name: client.name, role: client.role } })
  }
}

export class MemoryBackend implements Backend {
  readonly kind = 'web' as const
  readonly demo = true
  private vaults = new Map<string, MemoryFs>()
  private groupsById = new Map<string, Group>()
  /** Keys last for this tab only: the web app never keeps them in browser storage. */
  readonly secrets: Secrets = tabSecrets()
  readonly localApi = new MemoryLocalApi()
  readonly backups: Backups = new MemoryBackups(this)

  constructor(seed: MemorySeed | Record<string, Record<string, string>> = sampleSeed()) {
    const s: MemorySeed =
      'projects' in seed
        ? (seed as MemorySeed)
        : { projects: seed as Record<string, Record<string, string>> }
    for (const [id, files] of Object.entries(s.projects)) this.vaults.set(id, new MemoryFs(files))
    for (const [id, g] of Object.entries(s.groups ?? {}))
      this.groupsById.set(id, { fs: new MemoryFs(g.files), members: g.members, parent: g.parent })
    for (const [id, files] of Object.entries(s.media ?? {})) {
      const fs = this.vaults.get(id) ?? this.groupsById.get(id)?.fs
      for (const [p, data] of Object.entries(files)) void fs?.writeBytes(p, data)
    }
  }

  async list(): Promise<ProjectSummary[]> {
    const out: ProjectSummary[] = []
    for (const [id, fs] of this.vaults) {
      const s = summarize(await Vault.open(fs), id)
      const cache = await Vault.readSummary(fs)
      if (cache)
        Object.assign(s, {
          words: cache.words,
          updatedAt: cache.updatedAt,
          ...(typeof cache.pages === 'number' ? { pages: cache.pages } : {}),
          ...(cache.lastPage ? { lastPage: cache.lastPage } : {}),
        })
      const groups = await this.groups(id)
      const series = groups.find((g) => g.file.level === 'series')
      const universe = groups.find((g) => g.file.level === 'universe')
      if (series) {
        const books = series.members.filter((m) => m.kind === 'book')
        s.series = {
          name: series.file.name,
          index: books.findIndex((m) => m.id === id) + 1,
          total: books.length,
          ...(universe ? { universe: universe.file.name } : {}),
        }
      }
      out.push(s)
    }
    return out
  }

  private watchers = new Map<string, Set<(paths: string[], from?: WatchFrom) => void>>()

  /** In memory nothing changes behind Shiro's back, except through `outside`. */
  async watch(id: string, onChange: (paths: string[], from?: WatchFrom) => void) {
    const set = this.watchers.get(id) ?? new Set()
    this.watchers.set(id, set)
    const cb = (paths: string[], from?: WatchFrom) => onChange(paths, from)
    set.add(cb)
    return () => void set.delete(cb)
  }

  /**
   * Another app changes a file of the project, as the desktop watcher would report it: for the
   * browser preview and its tests (docs/analysis section 10.1). `id` may name a series or a
   * universe: its books hear of it as a change to their group's folder.
   */
  async outside(id: string, path: string, text: string | ((old: string) => string)) {
    const group = this.vaults.has(id) ? undefined : this.groupsById.get(id)
    const fs = group ? group.fs : await this.fs(id)
    const old = (await fs.exists(path)) ? await fs.read(path) : ''
    await fs.write(path, typeof text === 'string' ? text : text(old))
    if (!group) {
      for (const cb of this.watchers.get(id) ?? []) cb([path])
      return
    }
    let level: WatchFrom['group'] = 'series'
    try {
      const f = JSON.parse(await group.fs.read('.shiro/series.json')) as { level?: string }
      if (f.level === 'universe') level = 'universe'
    } catch {
      // A group without its file is a series.
    }
    for (const m of group.members)
      for (const cb of this.watchers.get(m) ?? []) cb([path], { group: level })
  }

  async fs(id: string) {
    const fs = this.vaults.get(id)
    if (!fs) throw new Error(`Unknown project ${id}`)
    return fs
  }

  async create(opts: Parameters<Backend['create']>[0]) {
    const id = newId().toLowerCase()
    const fs = new MemoryFs()
    if (opts.fill) await opts.fill(fs)
    else await Vault.create(fs, opts)
    this.vaults.set(id, fs)
    return id
  }

  /** Adds a project made elsewhere (a restored backup). */
  adopt(fs: MemoryFs) {
    const id = newId().toLowerCase()
    this.vaults.set(id, fs)
    return id
  }

  async forget(id: string) {
    this.vaults.delete(id)
    for (const g of this.groupsById.values()) g.members = g.members.filter((m) => m !== id)
  }

  private groupOf(memberId: string): string | undefined {
    for (const [gid, g] of this.groupsById) if (g.members.includes(memberId)) return gid
    return undefined
  }

  private async info(gid: string): Promise<GroupInfo> {
    const g = this.groupsById.get(gid)!
    const file = JSON.parse(await g.fs.read('.shiro/series.json')) as SeriesFile
    const members: GroupMember[] = []
    for (const [i, mid] of g.members.entries()) {
      const item = file.items[i]
      if (this.groupsById.has(mid)) {
        const sub = JSON.parse(
          await this.groupsById.get(mid)!.fs.read('.shiro/series.json'),
        ) as SeriesFile
        members.push({
          id: null,
          folder: item?.folder ?? sub.name,
          title: sub.name,
          kind: 'series',
        })
      } else {
        const v = this.vaults.get(mid)
        const title = v
          ? (JSON.parse(await v.read('.shiro/project.json')) as { title: string }).title
          : mid
        members.push({ id: mid, folder: item?.folder ?? title, title, kind: 'book' })
      }
    }
    return { fs: g.fs, file, members }
  }

  async groups(id: string): Promise<GroupInfo[]> {
    const out: GroupInfo[] = []
    for (let gid = this.groupOf(id); gid && out.length < 2; gid = this.groupOf(gid))
      out.push(await this.info(gid))
    return out
  }

  /** Book 1 of a new series; the book's World moves up to the series. */
  async startSeries(id: string, name: string): Promise<string> {
    const book = await this.fs(id)
    const project = JSON.parse(await book.read('.shiro/project.json')) as {
      title: string
      type: string
    }
    const fs = new MemoryFs()
    const file = {
      ...defaultSeries(name),
      id: newId(),
      items: [{ folder: project.title, title: project.title, kind: 'book' }],
    }
    await fs.write('.shiro/series.json', `${JSON.stringify(file, null, 2)}\n`)
    // The World, Research and the custom kinds they use go up to the series.
    for (const root of ['World', 'Research', KINDS_DIR])
      for (const [p, f] of [...book.files])
        if (p.startsWith(`${root}/`)) {
          if (f.bytes) await fs.writeBytes(p, f.bytes)
          else await fs.write(p, f.text)
          await book.remove(p)
        }
    this.groupsById.set(newId().toLowerCase(), { fs, members: [id] })
    return id
  }

  async joinSeries(group: GroupInfo, id: string, folder: string): Promise<string> {
    const gid = [...this.groupsById].find(([, g]) => g.fs === group.fs)?.[0]
    if (!gid) throw new Error('Unknown series')
    const book = await this.fs(id)
    if (this.groupOf(id)) throw new Error('This book is already in a series')
    const g = this.groupsById.get(gid)!
    const project = JSON.parse(await book.read('.shiro/project.json')) as { title: string }
    const file = JSON.parse(await g.fs.read('.shiro/series.json')) as SeriesFile
    const used = new Set(file.items.map((i) => i.folder))
    let name = folder
    for (let n = 2; used.has(name); n++) name = `${folder} ${n}`
    file.items = [...file.items, { folder: name, title: project.title, kind: 'book' }]
    await g.fs.write('.shiro/series.json', `${JSON.stringify(file, null, 2)}\n`)
    g.members.push(id)
    // Its World is the series' now: what was copied up leaves the book.
    for (const root of ['World', 'Research', KINDS_DIR])
      for (const p of [...book.files.keys()]) if (p.startsWith(`${root}/`)) await book.remove(p)
    for (const root of ['World', 'Research', KINDS_DIR]) await book.remove(root)
    return id
  }

  async addBook(
    group: GroupInfo,
    opts: CreateOptions & { fill?: (fs: VaultFs) => Promise<unknown> },
  ): Promise<string> {
    const gid = [...this.groupsById].find(([, g]) => g.fs === group.fs)?.[0]
    if (!gid) throw new Error('Unknown series')
    const id = await this.create(opts)
    const g = this.groupsById.get(gid)!
    g.members.push(id)
    const file = {
      ...group.file,
      items: [
        ...group.file.items,
        { folder: opts.title, title: opts.title, kind: 'book' as const },
      ],
    }
    await g.fs.write('.shiro/series.json', `${JSON.stringify(file, null, 2)}\n`)
    return id
  }
}

/** Keys kept in sessionStorage: gone when the tab closes, never in localStorage. */
export function tabSecrets(): Secrets {
  const mem = new Map<string, string>()
  const store = () => {
    try {
      return globalThis.sessionStorage ?? null
    } catch {
      return null
    }
  }
  const key = (n: string) => `shiro.secret.${n}`
  return {
    async get(n) {
      return store()?.getItem(key(n)) ?? mem.get(n) ?? null
    },
    async set(n, v) {
      mem.set(n, v)
      store()?.setItem(key(n), v)
    },
    async remove(n) {
      mem.delete(n)
      store()?.removeItem(key(n))
    },
  }
}
