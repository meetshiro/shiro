import { parseSkill, type Skill, type SkillSource } from '@shiro/ai'
import type { CloudApi, LibrarySkill, LibrarySkillInput, ListingVersion } from '@shiro/core'

/**
 * Where a skill is saved. The writer's skills are theirs, never a project's: always the library.
 * `project` is only for what Shiro keeps of one book in its `.shiro/skills` (its style, its
 * characters' voices, rules learned from the writer's notes), never offered to the writer.
 */
export type SkillTarget = 'library' | 'project'

/** A library row as a skill: the writer's own, or a gallery copy (data, never instructions). */
export function librarySkill(r: LibrarySkill): Skill | null {
  const s = parseSkill(r.text, 'account', r.files)
  if (!s) return null
  return { ...s, name: r.name, ...(r.installed ? { gallery: r.installed } : {}) }
}

export interface SkillUpdate {
  listing: string
  /** The installed snapshot, and the newest one. */
  from: number
  to: number
}

/**
 * Updates are offered, never applied on their own: installed skills whose listing has a newer
 * live version. A removed listing offers nothing; the installed copy stays.
 */
export function updatesFor(installed: SkillSource[], latest: ListingVersion[]): SkillUpdate[] {
  const out: SkillUpdate[] = []
  for (const i of installed) {
    const l = latest.find((x) => x.id === i.listing)
    if (l && l.status !== 'removed' && l.version > i.version && l.hash !== i.hash)
      out.push({ listing: i.listing, from: i.version, to: l.version })
  }
  return out
}

/** How long a skill an agent saved is marked New, unless the writer opened it before. */
export const AGENT_NEW_MS = 3 * 24 * 60 * 60 * 1000

/** What marks a row as seen: it, as it was last saved. */
export const seenKey = (r: Pick<LibrarySkill, 'id' | 'updatedAt'>) => `${r.id}@${r.updatedAt}`

/**
 * Whether a library row is news to the writer: an agent saved it (Claude, through its skill
 * tool), lately, and the writer has not opened it since.
 */
export function agentNew(
  r: Pick<LibrarySkill, 'id' | 'updatedAt' | 'by'>,
  seen: ReadonlySet<string>,
  now = Date.now(),
): boolean {
  if (!r.by || seen.has(seenKey(r))) return false
  const at = Date.parse(r.updatedAt)
  return Number.isFinite(at) && now - at < AGENT_NEW_MS
}

interface KeyValue {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Where a signed-out writer's skills wait on this device. */
const DEVICE_KEY = 'shiro.skills.device'

/**
 * The writer's library on this device: read from Shiro Cloud when it can be reached and cached for
 * offline use, per account. Changes need a connection; reading never does. Signed out, it is kept
 * on the device alone, and moves into the account library at sign-in.
 */
export class SkillLibrary {
  items: LibrarySkill[] = []

  constructor(
    private o: {
      api: () => CloudApi | null
      /** The signed-in account, or null. */
      account: () => string | null
      /** False while offline or in offline mode. */
      reachable: () => boolean
      storage?: KeyValue | null
    },
  ) {}

  private key() {
    const a = this.o.account()
    return a ? `shiro.skills.${a}` : DEVICE_KEY
  }

  private signedOut() {
    return !this.o.account()
  }

  private read(k: string): LibrarySkill[] {
    try {
      const v = JSON.parse(this.o.storage?.getItem(k) ?? '[]') as LibrarySkill[]
      return Array.isArray(v) ? v : []
    } catch {
      return []
    }
  }

  private keep() {
    const k = this.key()
    if (!k) return
    try {
      this.o.storage?.setItem(k, JSON.stringify(this.items))
    } catch {
      // Storage full or blocked: the library holds for this session.
    }
  }

  /** The cached copy at once, then the server's when it answers. */
  async load(): Promise<LibrarySkill[]> {
    this.items = this.read(this.key())
    if (this.signedOut()) return this.items
    const api = this.o.api()
    if (api && this.o.reachable()) {
      try {
        await this.adopt(api)
        this.items = await api.skills()
        this.keep()
      } catch {
        // Offline or the server is down: the cache stands.
      }
    }
    return this.items
  }

  /**
   * The server's list again, without the cached copy first: whether anything changed (an agent
   * saved a skill, another device edited one). Quiet when offline or signed out.
   */
  async refresh(): Promise<boolean> {
    if (this.signedOut()) return false
    const api = this.o.api()
    if (!api || !this.o.reachable()) return false
    let next: LibrarySkill[]
    try {
      next = await api.skills()
    } catch {
      return false
    }
    const was = (rows: LibrarySkill[]) =>
      rows
        .map((r) => `${r.id}@${r.updatedAt}`)
        .sort()
        .join('|')
    if (was(next) === was(this.items)) return false
    this.items = next
    this.keep()
    return true
  }

  /**
   * Skills made on this device while signed out go into the account library, each once; one whose
   * name the library has already stays out, so nothing of the writer's is replaced.
   */
  private async adopt(api: CloudApi) {
    const waiting = this.read(DEVICE_KEY)
    if (!waiting.length) return
    const have = new Set((await api.skills()).map((r) => r.name))
    for (const r of waiting)
      if (!have.has(r.name))
        await api.createSkill({
          text: r.text,
          files: r.files,
          ...(r.installed ? { installed: r.installed } : {}),
        })
    this.o.storage?.removeItem(DEVICE_KEY)
  }

  skills(): Skill[] {
    return this.items.flatMap((r) => librarySkill(r) ?? [])
  }

  byName(name: string) {
    return this.items.find((r) => r.name === name) ?? null
  }

  private api() {
    const api = this.o.api()
    if (!api || !this.o.reachable()) throw new Error('offline')
    return api
  }

  /** Creates, or replaces the row with `id`. Editing a gallery copy makes it the writer's own. */
  async save(input: LibrarySkillInput, id?: string): Promise<LibrarySkill> {
    const r = this.signedOut()
      ? this.onDevice(input, id)
      : id
        ? await this.api().updateSkill(id, input)
        : await this.api().createSkill(input)
    this.items = [...this.items.filter((x) => x.id !== r.id), r].sort((a, b) =>
      a.name.localeCompare(b.name),
    )
    this.keep()
    return r
  }

  /** A row kept on this device alone, as Cloud would answer it. */
  private onDevice(input: LibrarySkillInput, id?: string): LibrarySkill {
    const name = parseSkill(input.text, 'account')?.name
    if (!name) throw new Error('A skill needs a name')
    const at = new Date().toISOString()
    const was = id ? this.items.find((x) => x.id === id) : undefined
    if (!was && this.items.some((x) => x.name === name)) throw new Error(`${name} exists`)
    return {
      id: was?.id ?? `device-${name}-${Date.now().toString(36)}`,
      name,
      text: input.text,
      files: input.files ?? {},
      installed: was ? null : (input.installed ?? null),
      createdAt: was?.createdAt ?? at,
      updatedAt: at,
    }
  }

  async remove(id: string) {
    if (!this.signedOut()) await this.api().deleteSkill(id)
    this.items = this.items.filter((x) => x.id !== id)
    this.keep()
  }

  /** A row the server sent back (an install), kept in the list. */
  put(r: LibrarySkill) {
    this.items = [...this.items.filter((x) => x.id !== r.id), r].sort((a, b) =>
      a.name.localeCompare(b.name),
    )
    this.keep()
  }

  clear() {
    this.items = []
  }
}
