import type { Document } from 'yaml'
import { parseFile, serializeFile } from '../vault/frontmatter'
import { basename, dirname, FOLDER_ID_FILE, join, trashPath, type VaultFs } from '../vault/fs'
import { noteTrashed, restoreTrashed, trashFile } from '../vault/trash'
import { newId } from '../vault/ids'
import { merge3 } from '../diff'
import { LinkIndex, linkTargets, relinkPages } from '../links'
import { safeTitle } from '../vault/names'
import { fileExtension } from './documents'
import { KIND_FOLDERS, isPageKind, kindOf, type EntryKind, type WorldRoot } from './kinds'
import type { History } from '../history'
import { readMap, type MapBlock } from './maps'
import type { ChangeBus, ChangeOrigin } from '../story/changes'
import {
  freeLanguageCode,
  isLanguageCode,
  languageCode,
  languageWords,
  loanWords,
  type LanguageWords,
} from './language'

/** What Shiro sees of an entry: always, only when it is mentioned (default), or never. */
export type Include = 'always' | 'mentioned' | 'never'

export interface Relation {
  /** The other entry's name. */
  to: string
  kind: string
  /**
   * The position from which the relationship holds (docs/analysis 17.2): a scene id or
   * `book:<id>`. Before it, the map and the tree hide it. `since` in older files is read as this.
   */
  from?: string
  /** The position from which it no longer holds. */
  until?: string
}

export interface Entry {
  id: string
  kind: EntryKind
  name: string
  /** Path inside the World's file system. */
  path: string
  /** The folder under the root that holds it: its kind's (`Characters`), or a folder of the writer's. */
  folder: string
  /**
   * The shelf inside that folder ('' when the entry sits in the folder itself): a subfolder the
   * writer made to group entries, `House Vey` or `House Vey/Cadets`. It never changes the kind.
   */
  shelf: string
  aliases: string[]
  /** All front matter, fields included. */
  data: Record<string, unknown>
  /** Free notes, in Markdown. */
  body: string
  include: Include
  relations: Relation[]
  /**
   * Media files beside the entry (`assets/`). The first image is its main one (`mainImage`), unless
   * `image_view` is `none`: then its images are files it holds, and none is its picture.
   */
  media: string[]
  /** When its file last changed, in ms, when the file system says. */
  edited?: number
}

/**
 * How a folder's rows are ordered (docs/world/README.md, "Order"): the writer's own order, by name,
 * by when the file last changed or was made, or by the book (first seen, most named: the app
 * computes those two from the story).
 */
export type WorldSort = 'own' | 'name' | 'edited' | 'made' | 'story' | 'named'

export interface FolderOrder {
  /** Name when not set. */
  sort?: WorldSort
  reverse?: boolean
  /** Folders before files; true when not set. */
  foldersFirst?: boolean
  /** The writer's own order: `e:<entry id>` and `f:<folder name>`, first to last. */
  order?: string[]
  /** At the root: the kinds' folders hidden while they hold nothing. */
  hidden?: string[]
}

export interface MediaItem {
  id: string
  /** Path of the file inside the World's file system. */
  file: string
  caption: string
  /** `file`: a text or Word document, shown by its name (chat uploads). */
  type: 'image' | 'video' | 'audio' | 'pdf' | 'file'
  /** Cells the tile spans on the board: 1 or 2 in each direction. */
  w?: 1 | 2
  h?: 1 | 2
  /** Seconds, for clips and recordings. */
  duration?: number
}

export interface MediaBoard {
  id: string
  name: string
  path: string
  /** Names of the entries this board belongs to. */
  links: string[]
  items: MediaItem[]
  /** The board as a map (docs/analysis 19): its image, pins, zones and routes. */
  map?: MapBlock
}

export type StyleKind = 'invented' | 'spelling' | 'capitals' | 'fixed'

export interface StyleRule {
  word: string
  kind: StyleKind
  note?: string
}

const STYLE_FILE = 'style-sheet.md'
/** The order of each folder's rows, hidden so Obsidian and the scan pass it by. */
export const ORDER_FILE = '.order.json'
const MD = /\.md$/i
const BOARD = /\.board\.json$/i
const CANVAS_EXT = '.canvas'
/** An empty JSON Canvas, written as `serializeCanvas` writes one. */
const EMPTY_CANVAS = '{\n\t"nodes": [],\n\t"edges": []\n}\n'

/**
 * A whiteboard's JSON Canvas file, in the World's file system: the page's `canvas` (a file name
 * beside the page), else the page's own name with `.canvas`. Beside the page, so moving or
 * renaming a folder carries both.
 */
export function whiteboardFile(e: Pick<Entry, 'path' | 'data'>): string {
  const own = typeof e.data.canvas === 'string' ? e.data.canvas.trim() : ''
  const name = own && !own.includes('/') ? own : basename(e.path).replace(MD, CANVAS_EXT)
  return join(dirname(e.path), name)
}

/**
 * The World (fiction) or Research (non-fiction, memoir) of one level: a book, a series or a
 * universe. Entries are Markdown files in `<root>/<Kind>/`; fields live in the front matter and
 * notes in the body. Media boards are `.board.json` files in `<root>/Media/`. Inside a kind's folder
 * the writer can make shelves, subfolders at any depth, to group entries: the kind still comes from
 * the folder under the root (docs/world/README.md).
 */
/** What `World.savePage` saved: the page as it is now, its text, and what was merged. */
export interface PageSave {
  entry: Entry
  /** The text saved: the writer's, with changes made elsewhere merged in. */
  body: string
  /** Passages both sides changed; the writer's version was kept. */
  conflicts: number
  /** The file's text before the save, when it had changed elsewhere since `base`. */
  theirs: string | null
}

export class World {
  private entries = new Map<string, Entry>()
  private yaml = new Map<string, Document | null>()
  /** Every folder under the root and the shelves inside it, empty ones included. */
  private dirs = new Map<string, Set<string>>()
  boards: MediaBoard[] = []
  style: StyleRule[] = []
  /** Each folder's sort and the writer's own order, by its path under the root ('' for the root). */
  orders: Record<string, FolderOrder> = {}
  /**
   * The open book's history: each change to an entry's file is an entry of it, to list and undo
   * (docs/analysis section 11.6). The app sets it for the World of the book it opens.
   */
  history: History | null = null
  /** The open book's change bus: every change to an entry is an event (section 10.1). */
  bus: ChangeBus | null = null
  /** Who is changing entries now, for the bus. */
  origin: () => ChangeOrigin = () => 'writer'

  /** Records a change to an entry's file in the history, and sends it on the bus. */
  private async changed(
    id: string,
    name: string,
    change: {
      path: string
      before: string | null
      after: string | null
      was?: string
      trashed?: string
    },
  ) {
    await this.history?.entry(id, name, change)
    this.bus?.emit({ entries: [id], files: [change.path], origin: this.origin() })
  }

  private async textAt(path: string): Promise<string | null> {
    try {
      return await this.fs.read(path)
    } catch {
      return null
    }
  }

  private constructor(
    readonly fs: VaultFs,
    readonly root: WorldRoot,
  ) {}

  /**
   * A Carnet's World (docs/specs/2026-12-06-carnet.md): rooted at the project's own folder, where
   * folders are only folders and a page's kind comes only from its front matter.
   */
  get carnet(): boolean {
    return this.root === ''
  }

  /** A path under the root, from a path in the project ('' for the root itself). */
  private pathUnder(path: string): string {
    if (!this.root) return path
    return path === this.root ? '' : path.slice(this.root.length + 1)
  }

  static async open(fs: VaultFs, root: WorldRoot): Promise<World> {
    const w = new World(fs, root)
    await w.scan()
    return w
  }

  /** While the files are read anew: an id met twice is then two files, not one read again. */
  private scanning = false

  async scan(): Promise<void> {
    this.scanning = true
    try {
      await this.scanNow()
    } finally {
      this.scanning = false
    }
  }

  private async scanNow(): Promise<void> {
    this.entries.clear()
    this.yaml.clear()
    this.dirs.clear()
    this.boards = []
    for (const dir of await this.fs.list(this.root)) {
      if (dir.kind === 'file') {
        // Pages at the root: no kind until the writer gives them one.
        if (MD.test(dir.name) && (this.carnet || dir.name !== STYLE_FILE))
          await this.readEntry(join(this.root, dir.name), dir.mtime ?? null).catch(() => null)
        // A Carnet keeps media boards wherever the writer puts them, its root included.
        else if (this.carnet && BOARD.test(dir.name)) await this.readBoard(dir.name)
        continue
      }
      if (skipped(dir.name)) continue
      this.dirs.set(dir.name, new Set())
      await this.scanFolder(dir.name, '')
      // A Carnet's `Inbox/` is Shiro's (its captures are left out, `readEntry`). It is a folder of
      // the outline only when the writer keeps pages of their own there, as an Obsidian vault may.
      if (this.carnet && dir.name === CARNET_INBOX && !this.holdsPages(dir.name))
        this.dirs.delete(dir.name)
    }
    if (!this.carnet) await this.readStyle().catch(() => {})
    await this.readOrder()
  }

  /**
   * Reads again only what changed outside (`paths`, in the project): a page written, added or
   * removed, the order file. A Carnet's World is the whole project, and reading every page for
   * one that changed does not scale. Whatever it cannot place (a folder, a media board, a style
   * sheet, too many paths at once) reads everything again, as `scan` does.
   */
  async scanPaths(paths: string[]): Promise<void> {
    const mine = [...new Set(paths)].filter((p) => !this.root || p.startsWith(`${this.root}/`))
    if (mine.length > 200) return this.scan()
    const pages: string[] = []
    let order = false
    for (const p of mine) {
      const under = this.pathUnder(p)
      const parts = under.split('/')
      const name = parts[parts.length - 1] ?? ''
      if (under === ORDER_FILE) order = true
      // Shiro's own folders, hidden ones, attachments: nothing the outline lists.
      else if (parts.some((x) => skipped(x))) continue
      else if (MD.test(name)) {
        if (!this.carnet && under === STYLE_FILE) return this.scan()
        pages.push(p)
      } else if (BOARD.test(name) || !ATTACHMENT.test(name)) return this.scan()
    }
    this.scanning = true
    try {
      for (const path of pages) {
        const old = this.at(path)
        if (old) {
          this.entries.delete(old.id)
          this.yaml.delete(old.id)
        }
        if (!(await this.fs.exists(path).catch(() => false))) continue
        // Unreadable, or a capture in a Carnet's Inbox: not a page.
        const e = await this.readEntry(path).catch(() => null)
        if (!e) continue
        if (old && old.id !== e.id) this.was.set(old.id, e.id)
        if (e.folder) this.noteDir(e.folder, e.shelf)
      }
    } finally {
      this.scanning = false
    }
    if (order) await this.readOrder()
  }

  /** Reads one folder or shelf, and the shelves inside it. */
  private async scanFolder(folder: string, shelf: string) {
    const here = join(this.root, folder, shelf)
    for (const e of await this.fs.list(here)) {
      const path = join(here, e.name)
      if (e.kind === 'dir') {
        if (skipped(e.name)) continue
        const inner = join(shelf, e.name)
        this.dirs.get(folder)!.add(inner)
        await this.scanFolder(folder, inner)
      } else if (BOARD.test(e.name)) await this.readBoard(path)
      else if (MD.test(e.name))
        // One file that cannot be read (another encoding) is left as it is; the rest opens.
        await this.readEntry(path, e.mtime ?? null).catch(() => null)
    }
  }

  /**
   * Reads one entry's file. `edited` is its file's time when a scan reads it (null when the file
   * system does not say, so the entry does not pass for one just changed); a save is now.
   */
  private async readEntry(path: string, edited: number | null = Date.now()): Promise<Entry> {
    const parsed = parseFile(await this.fs.read(path))
    const d = parsed.data
    if (this.carnet && d.type === 'capture' && path.startsWith(`${CARNET_INBOX}/`))
      throw new Error(`A capture, not a page: ${path}`)
    let id = ownId(d.id) ?? `path:${path}`
    // Two files with one id (a copy made outside Shiro): both are entries. The copy is known by
    // its path until its first save, which gives it an id of its own, as a scene's copy gets.
    const had = this.scanning ? this.entries.get(id) : undefined
    if (had && had.path !== path) {
      const stem = (p: string) => basename(p).replace(MD, '').toLowerCase()
      // The copy is the file named after the other ("Mara (old draft)"), else the later one read.
      if (stem(had.path) !== stem(path) && stem(had.path).startsWith(stem(path))) {
        const yaml = this.yaml.get(id)
        had.id = `path:${had.path}`
        this.entries.set(had.id, had)
        if (yaml !== undefined) this.yaml.set(had.id, yaml)
      } else id = `path:${path}`
    }
    const { folder, shelf } = this.place(path)
    const entry: Entry = {
      id,
      // In a Carnet the folder never sets the kind: only `type:` does.
      kind: kindOf(d.type, this.carnet ? '' : folder),
      name: typeof d.name === 'string' && d.name ? d.name : basename(path).replace(MD, ''),
      path,
      folder,
      shelf,
      aliases: strings(d.aliases),
      data: d,
      body: parsed.body,
      include: d.include === 'always' || d.include === 'never' ? d.include : 'mentioned',
      relations: relations(d.relations),
      media: strings(d.media),
      ...(edited ? { edited } : {}),
    }
    this.entries.set(id, entry)
    this.yaml.set(id, parsed.yaml)
    return entry
  }

  private async readBoard(path: string) {
    try {
      const raw = JSON.parse(await this.fs.read(path)) as Partial<MediaBoard>
      const { map: rawMap, ...other } = raw
      const map = readMap(rawMap)
      this.boards.push({
        ...other,
        ...(map ? { map } : {}),
        id: raw.id ?? path,
        name: raw.name ?? basename(path).replace(BOARD, ''),
        path,
        links: raw.links ?? [],
        items: raw.items ?? [],
      })
    } catch {
      // A board that cannot be read is left alone on disk.
    }
  }

  // ---------------------------------------------------------------- entries

  /**
   * The entries, by name; of one kind when given. Diagrams and mind maps are pages, not things of
   * the story: they come only when asked for by kind, or with `pages`.
   */
  list(kind?: EntryKind, opts: { pages?: boolean } = {}): Entry[] {
    const all = [...this.entries.values()]
    return (
      kind
        ? all.filter((e) => e.kind === kind)
        : opts.pages
          ? all
          : all.filter((e) => !isPageKind(e.kind))
    ).sort((a, b) => a.name.localeCompare(b.name))
  }

  get(id: string): Entry | undefined {
    const e = this.entries.get(id)
    if (e) return e
    // A page known by its file (`path:`) changes id when it is renamed, moved, or given an id at
    // its first save: what was open under the old one still is.
    let next = this.was.get(id)
    for (let i = 0; next && i < 8; i++) {
      const hit = this.entries.get(next)
      if (hit) return hit
      next = this.was.get(next)
    }
    return id.startsWith('path:') ? this.at(id.slice('path:'.length)) : undefined
  }

  /** An entry known by its file takes its new file's id, the old one still finding it (`get`). */
  private rekey(e: Entry) {
    if (!e.id.startsWith('path:') || e.id === `path:${e.path}`) return
    const old = e.id
    const yaml = this.yaml.get(old)
    this.entries.delete(old)
    this.yaml.delete(old)
    e.id = `path:${e.path}`
    this.entries.set(e.id, e)
    if (yaml !== undefined) this.yaml.set(e.id, yaml)
    this.was.set(old, e.id)
    for (const o of Object.values(this.orders))
      if (o.order?.includes(`e:${old}`))
        o.order = o.order.map((k) => (k === `e:${old}` ? `e:${e.id}` : k))
  }

  /**
   * A folder went from `from` to `to` (paths in the project): the pages in it that are known by
   * their file are known by their new one after the next reading, the old id still finding them.
   */
  private carry(from: string, to: string) {
    for (const e of this.entries.values()) {
      if (!e.id.startsWith('path:') || !e.path.startsWith(`${from}/`)) continue
      const next = `path:${to}${e.path.slice(from.length)}`
      this.was.set(e.id, next)
      for (const o of Object.values(this.orders))
        if (o.order?.includes(`e:${e.id}`))
          o.order = o.order.map((k) => (k === `e:${e.id}` ? `e:${next}` : k))
    }
  }

  /** The ids of the pages in a folder (a path under the root), at any depth. */
  private idsUnder(dir: string): string[] {
    return [...this.entries.values()]
      .filter((e) => under(join(e.folder, e.shelf), dir))
      .map((e) => e.id)
  }

  private linking = false

  /**
   * In a Carnet, a page is linked by its name or by its path (`[[Ideas/Plan]]`), so renaming or
   * moving it, or a folder that holds it, would leave links pointing nowhere, or at another page
   * of the same name. `op` runs, then each link that reached one of `ids` reaches it again
   * (`relinkPages`). A book's World, where a kind's entries are told apart by name, is left to
   * `relink`.
   */
  private async linked<T>(ids: () => string[], op: () => Promise<T>): Promise<T> {
    if (!this.carnet || this.linking) return op()
    this.linking = true
    this.relinked = []
    try {
      // By the ids the pages have now: one may be asked for by an id it had earlier.
      const moved = ids().map((id) => this.get(id)?.id ?? id)
      const before = new LinkIndex(linkTargets(null, this.list(undefined, { pages: true })))
      const out = await op()
      this.relinked = await relinkPages(this, before, moved)
      return out
    } finally {
      this.linking = false
    }
  }

  /** The pages whose links the last rename or move rewrote, for whoever shows them to read again. */
  relinked: string[] = []

  /** The ids entries had earlier in this session, each with the one that took its place. */
  private was = new Map<string, string>()

  /** The entry a file holds, by its path. */
  private at(path: string): Entry | undefined {
    for (const x of this.entries.values()) if (x.path === path) return x
    return undefined
  }

  /** Whether a folder at the root holds a page or a folder of its own. */
  private holdsPages(folder: string): boolean {
    if (this.dirs.get(folder)?.size) return true
    for (const e of this.entries.values()) if (e.folder === folder) return true
    return false
  }

  /** Finds an entry by name or alias, ignoring case. */
  find(name: string): Entry | undefined {
    const n = name.trim().toLowerCase()
    for (const e of this.entries.values())
      if (e.name.toLowerCase() === n || e.aliases.some((a) => a.toLowerCase() === n)) return e
    return undefined
  }

  /**
   * A new entry, in its kind's folder by default. `shelf` puts it on a shelf of that folder;
   * `folder` puts it in a folder of the writer's (a kind of their own, read as `custom`); `root`
   * makes it a page at the root, with no kind (`custom`).
   */
  async create(
    kind: EntryKind,
    name: string,
    data: Record<string, unknown> = {},
    where: { folder?: string; shelf?: string; root?: boolean } = {},
  ): Promise<Entry> {
    // A Carnet makes a page where the writer is, never in a kind's folder: the root by default.
    const top = where.root
      ? ''
      : where.folder
        ? safeTitle(where.folder)
        : this.carnet
          ? ''
          : KIND_FOLDERS[kind]
    const folder = join(this.root, top, where.root ? '' : (where.shelf ?? ''))
    await this.fs.mkdir(folder)
    if (top) this.noteDir(top, where.shelf ?? '')
    const path = await this.freePath(folder, safeTitle(name), '.md')
    const id = newId()
    // A language gets its code once, so passages marked with it hold through renames. Made with a
    // placeholder name (`code: ''`), it gets it when first renamed, from its real name.
    if (kind === 'language' && data.code === '') {
      data = { ...data }
      delete data.code
    } else if (kind === 'language' && !(typeof data.code === 'string' && isLanguageCode(data.code)))
      data = { ...data, code: this.freeCode(name) }
    // A whiteboard's cards are a JSON Canvas file of its own beside the page (Obsidian opens it).
    if (kind === 'whiteboard') {
      const board = await this.freePath(folder, basename(path).replace(MD, ''), CANVAS_EXT)
      await this.fs.write(board, EMPTY_CANVAS)
      data = { ...data, canvas: basename(board) }
    }
    // The name is the file's name. When the file cannot be named so (a "?", a quote, a "/", or
    // the name is taken), the name is kept in the entry, or it would change at the next reading.
    const named = basename(path).replace(MD, '') === name || data.name !== undefined ? {} : { name }
    const front = {
      id,
      // A Carnet's page with no kind has no `type:`, as a note another app wrote has none.
      ...(this.carnet && kind === 'custom' && data.type === undefined ? {} : { type: kind }),
      ...named,
      ...data,
      created: data.created ?? new Date().toISOString(),
    }
    const text = serializeFile(front, '')
    await this.fs.write(path, text)
    const e = await this.readEntry(path)
    await this.changed(e.id, e.name, { path, before: null, after: text })
    return e
  }

  /**
   * An entry from a dropped text or Markdown file: its name from the front matter or the file's
   * name, its fields from the front matter, and the rest as notes. The file's own id and type are
   * not kept, so it never collides with an entry that exists.
   */
  async importText(
    kind: EntryKind,
    fileName: string,
    text: string,
    where: { folder?: string; shelf?: string; root?: boolean } = {},
  ): Promise<Entry> {
    const { data, body } = parseFile(text.replace(/\r\n?/g, '\n'))
    const fields: Record<string, unknown> = { ...data }
    delete fields.id
    delete fields.type
    const stem = fileName.replace(/\.[^.]+$/, '')
    const name = typeof fields.name === 'string' && fields.name.trim() ? fields.name : stem
    delete fields.name
    const e = await this.create(kind, name, fields, where)
    return body.trim() ? this.update(e.id, {}, body) : e
  }

  /** Updates wait for each other: each one starts from what the one before wrote. */
  private updates: Promise<unknown> = Promise.resolve()

  /**
   * Changes fields and, when given, the notes. A field set to `undefined` is removed. An entry
   * with no id gets one, unless `asIs`: a change Shiro makes on its own in a page the writer did
   * not open (a link that follows a rename) leaves the page's front matter as it was.
   */
  update(
    id: string,
    patch: Record<string, unknown>,
    body?: string,
    opts: { asIs?: boolean } = {},
  ): Promise<Entry> {
    const run = this.updates.then(() => this.updateNow(id, patch, body, opts))
    this.updates = run.catch(() => undefined)
    return run
  }

  private async updateNow(
    id: string,
    patch: Record<string, unknown>,
    body: string | undefined,
    opts: { asIs?: boolean },
  ): Promise<Entry> {
    // An entry without an id gets one on its first update: one asked at the same time finds it
    // by its file.
    const e = this.require(id)
    id = e.id
    const data: Record<string, unknown> = { ...e.data, ...patch }
    // A field Shiro filled is the writer's once it changes: its AI dot goes (docs/start-with-ai,
    // "Make the book"). A patch that sets ai_filled itself is Shiro writing, and says what it filled.
    const dots = e.data.ai_filled
    if (Array.isArray(dots) && !('ai_filled' in patch)) {
      const same = (k: string) =>
        k === 'body'
          ? body === undefined || body === e.body
          : !(k in patch) || JSON.stringify(patch[k] ?? null) === JSON.stringify(e.data[k] ?? null)
      const left = (dots as unknown[]).filter((k) => typeof k === 'string' && same(k))
      if (left.length !== dots.length) data.ai_filled = left.length ? left : undefined
    }
    if (id.startsWith('path:') && !opts.asIs) data.id = newId()
    // A Carnet's page with no kind stays a page with no `type:`, as another app wrote it.
    // So does one whose kind is taken away (`type: undefined`): it is a page again.
    const plain = this.carnet && (e.kind === 'custom' || ('type' in patch && !patch.type))
    const type = data.type ?? (plain ? undefined : e.kind)
    const ordered = {
      ...(data.id === undefined ? {} : { id: data.id }),
      ...(type === undefined ? {} : { type }),
      ...data,
    }
    const before = await this.textAt(e.path)
    const text = serializeFile(ordered, body ?? e.body, this.yaml.get(id) ?? null)
    await this.fs.write(e.path, text)
    this.entries.delete(id)
    this.yaml.delete(id)
    const next = await this.readEntry(e.path)
    if (next.id !== id) this.was.set(id, next.id)
    await this.changed(next.id, next.name, { path: e.path, before, after: text })
    return next
  }

  /** A page's text as its file has it now, which may be newer than what was read. */
  async readPage(id: string): Promise<string> {
    const e = this.require(id)
    return parseFile(await this.fs.read(e.path)).body
  }

  /**
   * Saves a page's text as Write saves a scene (docs/specs/2026-12-06-carnet.md, "Editing pages"):
   * front matter is read fresh from the file and kept as it is, and a text changed elsewhere since
   * `base` (the text the editor started from) is merged three ways, the writer's words winning
   * where both changed the same ones. With `live`, the editor is bound to the file's shared text,
   * which is then the one kept. A page that had no id gets one, as with `update`.
   */
  savePage(
    id: string,
    body: string,
    opts: { base?: string; live?: unknown } = {},
  ): Promise<PageSave> {
    const run = this.updates.then(() => this.savePageNow(id, body, opts))
    this.updates = run.catch(() => undefined)
    return run
  }

  private async savePageNow(
    id: string,
    body: string,
    opts: { base?: string; live?: unknown },
  ): Promise<PageSave> {
    const e = this.require(id)
    const before = await this.textAt(e.path)
    let data: Record<string, unknown> = { ...e.data }
    let yaml = this.yaml.get(e.id) ?? null
    let current: string | null = null
    if (before !== null) {
      const now = parseFile(before)
      data = { ...now.data }
      yaml = now.yaml
      current = now.body
    }
    let conflicts = 0
    let theirs: string | null = null
    const ended = (t: string) => (t === '' || t.endsWith('\n') ? t : `${t}\n`)
    const bound =
      opts.live !== undefined && current !== null && this.fs.liveText?.(e.path)?.text === opts.live
    if (bound) body = current!
    else if (
      opts.base !== undefined &&
      current !== null &&
      ended(current) !== ended(opts.base) &&
      ended(current) !== ended(body)
    ) {
      const m = merge3(opts.base, body, current)
      theirs = current
      conflicts = m.conflicts
      body = m.text
    }
    // An id another app gave the page (a number) is its id here too, and is kept as written.
    if (ownId(data.id) === null) data.id = e.id.startsWith('path:') ? newId() : e.id
    // A Carnet's page with no kind stays a page with no `type:`, as another app wrote it.
    const type = data.type ?? (this.carnet && e.kind === 'custom' ? undefined : e.kind)
    const ordered = { id: data.id, ...(type === undefined ? {} : { type }), ...data }
    const text = serializeFile(ordered, body, yaml)
    if (text !== before) {
      await this.fs.write(e.path, text)
      this.entries.delete(e.id)
      this.yaml.delete(e.id)
    }
    const next = text !== before ? await this.readEntry(e.path) : e
    if (next.id !== e.id) this.was.set(e.id, next.id)
    if (text !== before)
      await this.changed(next.id, next.name, { path: e.path, before, after: text })
    return { entry: next, body: next.body, conflicts, theirs }
  }

  /** Renames the entry and its file. Mentions in the text are updated separately, on request. */
  async rename(id: string, name: string): Promise<Entry> {
    return this.linked(
      () => [id],
      () => this.renameNow(id, name),
    )
  }

  private async renameNow(id: string, name: string): Promise<Entry> {
    const e = this.require(id)
    const folder = dirname(e.path)
    const board = e.kind === 'whiteboard' ? whiteboardFile(e) : null
    const to = await this.freePath(folder, safeTitle(name), '.md', e.path)
    if (to !== e.path) {
      const was = e.path
      await this.fs.rename(e.path, to)
      e.path = to
      this.rekey(e)
      const text = await this.textAt(to)
      await this.changed(e.id, name, { path: to, was, before: text, after: text })
    }
    const patch: Record<string, unknown> = {}
    // Kept in the entry when it has a name there already, or when its file cannot have the name.
    if (e.data.name !== undefined || basename(e.path).replace(MD, '') !== name) patch.name = name
    if (e.kind === 'language' && !(typeof e.data.code === 'string' && isLanguageCode(e.data.code)))
      patch.code = this.freeCode(name, e.id)
    if (board) {
      const file = await this.carryCanvas(e, folder, basename(e.path).replace(MD, ''), board)
      if (file) patch.canvas = file
    }
    e.name = name
    return Object.keys(patch).length ? this.update(e.id, patch) : e
  }

  /**
   * Moves a whiteboard's canvas file to `dir`, named `stem`.canvas (or a free name beside it), so it
   * stays beside its page. Returns its new file name, or null when it did not move.
   */
  private async carryCanvas(
    e: Pick<Entry, 'path' | 'data'>,
    dir: string,
    stem: string,
    from = whiteboardFile(e),
  ): Promise<string | null> {
    if (!(await this.fs.exists(from))) return null
    const to = await this.freePath(dir, stem, CANVAS_EXT, from)
    if (to === from) return null
    await this.fs.rename(from, to)
    return basename(to)
  }

  /**
   * Moves the entry to the vault's `.trash/`, keeping its path so it can be restored, with the
   * files attached to it that nothing else uses: emptying the trash frees them too.
   */
  async trash(id: string): Promise<string> {
    const e = this.require(id)
    id = e.id
    const before = await this.textAt(e.path)
    const trashed = await trashPath(this.fs, e.path)
    await this.fs.mkdir(dirname(trashed))
    await this.fs.rename(e.path, trashed)
    const used = this.mediaUsed([id])
    const files: { from: string; to: string }[] = []
    if (e.kind === 'whiteboard') {
      const board = whiteboardFile(e)
      const to = (await this.fs.exists(board))
        ? await trashFile(this.fs, board).catch(() => null)
        : null
      if (to) files.push({ from: board, to })
    }
    for (const m of e.media) {
      if (used.has(m) || !(await this.fs.exists(m))) continue
      // A file this writer may not move (a co-author's role) stays where it is.
      const to = await trashFile(this.fs, m).catch(() => null)
      if (to) files.push({ from: m, to })
    }
    await noteTrashed(this.fs, trashed, e.path, files)
    this.entries.delete(id)
    await this.changed(e.id, e.name, { path: e.path, before, after: null, trashed })
    return trashed
  }

  /**
   * Deletes entries for good, not to the trash, with the files attached to them that nothing else
   * uses: undoing a drop of files the writer still has on their computer. On a cloud project the
   * space they took is freed.
   */
  async erase(ids: string[]): Promise<void> {
    const gone = new Set(ids.map((id) => this.get(id)?.id).filter((id): id is string => !!id))
    const used = this.mediaUsed(gone)
    for (const id of gone) {
      const e = this.require(id)
      const before = await this.textAt(e.path)
      for (const m of e.media) if (!used.has(m)) await this.fs.remove(m)
      if (e.kind === 'whiteboard' && (await this.fs.exists(whiteboardFile(e))))
        await this.fs.remove(whiteboardFile(e))
      await this.fs.remove(e.path)
      this.entries.delete(id)
      this.yaml.delete(id)
      for (const o of Object.values(this.orders))
        if (o.order?.includes(`e:${id}`)) o.order = o.order.filter((k) => k !== `e:${id}`)
      await this.changed(e.id, e.name, { path: e.path, before, after: null })
    }
    await this.saveOrder()
  }

  /** Files the World uses outside these entries: other entries' media, boards' tiles and maps. */
  private mediaUsed(but: Iterable<string>): Set<string> {
    const skip = new Set(but)
    const used = new Set<string>()
    for (const e of this.entries.values()) if (!skip.has(e.id)) e.media.forEach((m) => used.add(m))
    for (const b of this.boards) {
      b.items.forEach((i) => used.add(i.file))
      if (b.map?.image) used.add(b.map.image)
    }
    return used
  }

  /**
   * Removes folders (by their paths under the root) that hold no entry and no file any more,
   * deepest first; a folder with something left in it stays. A kind's folder always stays.
   */
  async removeEmptyFolders(dirs: string[]): Promise<void> {
    const deepest = [...new Set(dirs)].sort((a, b) => b.split('/').length - a.split('/').length)
    const empty = async (at: string): Promise<boolean> => {
      for (const x of await this.fs.list(at)) {
        if (x.kind === 'file' && x.name !== FOLDER_ID_FILE) return false
        if (x.kind === 'dir' && !(await empty(join(at, x.name)))) return false
      }
      return true
    }
    let removed = false
    for (const dir of deepest) {
      if (!dir || this.isKindFolder(dir)) continue
      if ([...this.entries.values()].some((e) => under(join(e.folder, e.shelf), dir))) continue
      const at = join(this.root, dir)
      if (!(await empty(at))) continue
      await this.fs.remove(at)
      delete this.orders[dir]
      const up = this.orders[dirname(dir)]
      if (up?.order) up.order = up.order.filter((k) => k !== `f:${basename(dir)}`)
      removed = true
    }
    if (!removed) return
    await this.saveOrder()
    await this.scan()
  }

  /**
   * Brings an entry or a folder back from the trash to where it was (`from`), its files with it.
   * Returns the entry, or null for a folder or something no longer in the trash.
   */
  async untrash(trashed: string, from: string): Promise<Entry | null> {
    const to = await restoreTrashed(this.fs, { path: trashed, from })
    if (!to) return null
    await this.scan()
    const e = [...this.entries.values()].find((x) => x.path === to)
    if (e)
      await this.changed(e.id, e.name, { path: to, before: null, after: await this.textAt(to) })
    return e ?? null
  }

  // ---------------------------------------------------------------- folders and shelves

  /** The folders under the root that can hold entries, empty ones included (not Media). */
  folders(): string[] {
    return [...this.dirs.keys()]
      .filter((f) => this.carnet || f !== 'Media')
      .sort((a, b) => a.localeCompare(b))
  }

  /** The shelves of a folder, at every depth, in path order (`A`, `A/B`, `C`). */
  shelves(folder: string): string[] {
    return [...(this.dirs.get(folder) ?? [])].sort((a, b) => a.localeCompare(b))
  }

  /** Makes a shelf in a folder, inside `parent` when given, and returns its path in the folder. */
  async createShelf(folder: string, name: string, parent = ''): Promise<string> {
    const base = join(this.root, folder, parent)
    await this.fs.mkdir(base)
    const dir = await this.freePath(base, safeTitle(name), '')
    await this.fs.mkdir(dir)
    const shelf = join(parent, basename(dir))
    this.noteDir(folder, shelf)
    return shelf
  }

  /** A folder of the writer's under the root: a kind of their own, its entries read as `custom`. */
  async createFolder(name: string): Promise<string> {
    const dir = await this.freePath(this.root, safeTitle(name), '')
    await this.fs.mkdir(dir)
    const folder = basename(dir)
    this.noteDir(folder, '')
    return folder
  }

  /**
   * Puts the entry on another shelf of its folder ('' for the folder itself), or in another folder.
   * Moving to another kind's folder changes its kind; moving to a folder of the writer's makes it
   * `custom`. Its id, and so every link to it, stays.
   */
  async move(id: string, shelf: string, folder?: string): Promise<Entry> {
    return this.linked(
      () => [id],
      () => this.moveNow(id, shelf, folder),
    )
  }

  private async moveNow(id: string, shelf: string, folder?: string): Promise<Entry> {
    const e = this.require(id)
    id = e.id
    const top = folder ?? e.folder
    const dir = join(this.root, top, top ? shelf : '')
    if (dir === dirname(e.path)) return e
    await this.fs.mkdir(dir)
    if (top) this.noteDir(top, shelf)
    const to = await this.freePath(dir, basename(e.path).replace(MD, ''), '.md')
    const board = e.kind === 'whiteboard' ? whiteboardFile(e) : null
    await this.fs.rename(e.path, to)
    this.entries.delete(id)
    this.yaml.delete(id)
    let moved = await this.readEntry(to)
    if (moved.id !== id) this.was.set(id, moved.id)
    const text = await this.textAt(to)
    await this.changed(moved.id, moved.name, { path: to, was: e.path, before: text, after: text })
    if (board) {
      // Its canvas goes with it, under the page's name.
      const name = await this.carryCanvas(moved, dir, basename(to).replace(MD, ''), board)
      if (name) moved = await this.update(moved.id, { canvas: name })
    }
    // In a Carnet a page keeps its kind wherever it goes.
    if (this.carnet) return moved
    const kind = kindOf(undefined, top)
    return top === e.folder || moved.kind === kind ? moved : this.update(moved.id, { type: kind })
  }

  /** Renames a shelf; the entries on it keep their ids. Returns the shelf's new path. */
  async renameShelf(folder: string, shelf: string, name: string): Promise<string> {
    return this.linked(
      () => this.idsUnder(join(folder, shelf)),
      () => this.renameShelfNow(folder, shelf, name),
    )
  }

  private async renameShelfNow(folder: string, shelf: string, name: string): Promise<string> {
    const from = join(this.root, folder, shelf)
    const parent = dirname(shelf)
    const to = await this.freePath(join(this.root, folder, parent), safeTitle(name), '', from)
    if (to === from) return shelf
    await this.fs.rename(from, to)
    this.carry(from, to)
    await this.scan()
    return join(parent, basename(to))
  }

  /**
   * Removes a shelf without losing anything: the entries and shelves on it move up to where the
   * shelf was. Media in its `assets/` stays where it is linked from.
   */
  async removeShelf(folder: string, shelf: string): Promise<void> {
    return this.linked(
      () => this.idsUnder(join(folder, shelf)),
      () => this.removeShelfNow(folder, shelf),
    )
  }

  private async removeShelfNow(folder: string, shelf: string): Promise<void> {
    const parent = dirname(shelf)
    const prefix = `${shelf}/`
    for (const e of [...this.entries.values()]) {
      if (e.folder !== folder || (e.shelf !== shelf && !e.shelf.startsWith(prefix))) continue
      await this.move(e.id, join(parent, e.shelf.slice(shelf.length + 1)))
    }
    const dir = join(this.root, folder, shelf)
    // Only empty shelves left inside, all the way down: they are gone with it. A file anywhere
    // below (a picture in a nested assets folder) keeps the folder where it is.
    if (await holdsNoFiles(this.fs, dir)) await this.fs.remove(dir)
    await this.scan()
  }

  // ---------------------------------------------------------------- folders at any depth

  /**
   * Whether a folder (by its path under the root) is one of the kinds' own folders, which stay at
   * the root and keep their names.
   */
  isKindFolder(dir: string): boolean {
    if (this.carnet) return false
    return !dir.includes('/') && (Object.values(KIND_FOLDERS) as string[]).includes(dir)
  }

  /** Every folder, by its path under the root, empty ones included: `Lore`, `Lore/Magic`… */
  allFolders(): string[] {
    const out: string[] = []
    for (const top of this.folders()) {
      out.push(top)
      for (const s of this.shelves(top)) out.push(join(top, s))
    }
    return out
  }

  /** Makes a folder inside `parent` ('' for the root) and returns its path under the root. */
  async createFolderIn(parent: string, name: string): Promise<string> {
    if (!parent) return this.createFolder(name)
    const [top, ...rest] = parent.split('/')
    return join(top!, await this.createShelf(top!, name, rest.join('/')))
  }

  /**
   * Moves an entry into a folder by its path under the root ('' for the root, where it is a page
   * with no kind). Moving into another kind's folder changes its kind, as `move` does.
   */
  async moveInto(id: string, dir: string): Promise<Entry> {
    const [top = '', ...rest] = dir.split('/').filter(Boolean)
    return this.move(id, rest.join('/'), top)
  }

  /**
   * Moves a folder, with all it holds, into another (`to`, '' for the root). The kinds' own
   * folders stay where they are. Entries that land under another kind take it; files linked from
   * them follow. Returns the folder's new path.
   */
  async moveFolder(from: string, to: string): Promise<string> {
    return this.linked(
      () => this.idsUnder(from),
      () => this.moveFolderNow(from, to),
    )
  }

  private async moveFolderNow(from: string, to: string): Promise<string> {
    if (this.isKindFolder(from)) throw new Error(`A kind's folder stays at the root: ${from}`)
    if (to === from || to.startsWith(`${from}/`))
      throw new Error('A folder cannot go inside itself')
    if (dirname(from) === to) return from
    const src = join(this.root, from)
    await this.fs.mkdir(join(this.root, to))
    const dst = await this.freePath(join(this.root, to), basename(from), '')
    const was = [...this.entries.values()].filter((e) => under(join(e.folder, e.shelf), from))
    await this.fs.rename(src, dst)
    this.carry(src, dst)
    const next = this.pathUnder(dst)
    this.renameOrders(from, next)
    this.placeInOrder(dirname(from), to, `f:${basename(from)}`, `f:${basename(next)}`)
    await this.saveOrder()
    await this.scan()
    await this.relink(src, dst)
    await this.retype(was.map((e) => e.id))
    await this.saveOrder()
    return next
  }

  /** Renames a folder at any depth (not a kind's). Returns its new path. */
  async renameFolder(dir: string, name: string): Promise<string> {
    return this.linked(
      () => this.idsUnder(dir),
      () => this.renameFolderNow(dir, name),
    )
  }

  private async renameFolderNow(dir: string, name: string): Promise<string> {
    if (this.isKindFolder(dir)) throw new Error(`A kind's folder keeps its name: ${dir}`)
    const from = join(this.root, dir)
    const to = await this.freePath(join(this.root, dirname(dir)), safeTitle(name), '', from)
    if (to === from) return dir
    await this.fs.rename(from, to)
    this.carry(from, to)
    const next = this.pathUnder(to)
    this.renameOrders(dir, next)
    const parent = this.orders[dirname(dir)]
    if (parent?.order)
      parent.order = parent.order.map((k) =>
        k === `f:${basename(dir)}` ? `f:${basename(next)}` : k,
      )
    await this.saveOrder()
    await this.scan()
    await this.relink(from, to)
    await this.saveOrder()
    return next
  }

  /**
   * Deletes a folder (not a kind's). `up` keeps what it holds, moved to the folder above it (the
   * root for a top folder); `trash` sends its entries to the trash with it.
   */
  async removeFolder(dir: string, mode: 'up' | 'trash'): Promise<void> {
    return this.linked(
      () => (mode === 'up' ? this.idsUnder(dir) : []),
      () => this.removeFolderNow(dir, mode),
    )
  }

  private async removeFolderNow(dir: string, mode: 'up' | 'trash'): Promise<void> {
    if (this.isKindFolder(dir)) throw new Error(`A kind's folder stays: ${dir}`)
    const parent = dirname(dir)
    if (mode === 'trash') {
      // The folder goes whole, one item of the trash, with the files its entries alone use that
      // live outside it (in its kind's `assets/`).
      const at = join(this.root, dir)
      const inside = [...this.entries.values()].filter((e) => under(join(e.folder, e.shelf), dir))
      const used = this.mediaUsed(inside.map((e) => e.id))
      const files: { from: string; to: string }[] = []
      const seen = new Set<string>()
      for (const m of inside.flatMap((e) => e.media)) {
        if (used.has(m) || seen.has(m) || under(m, at) || !(await this.fs.exists(m))) continue
        seen.add(m)
        const to = await trashFile(this.fs, m).catch(() => null)
        if (to) files.push({ from: m, to })
      }
      const before = new Map<string, string | null>()
      for (const e of inside) before.set(e.id, await this.textAt(e.path))
      const trashed = await trashPath(this.fs, at)
      await this.fs.mkdir(dirname(trashed))
      await this.fs.rename(at, trashed)
      await noteTrashed(this.fs, trashed, at, files)
      for (const e of inside) {
        this.entries.delete(e.id)
        await this.changed(e.id, e.name, {
          path: e.path,
          before: before.get(e.id) ?? null,
          after: null,
          trashed: `${trashed}${e.path.slice(at.length)}`,
        })
      }
    } else {
      // Entries right inside go up; folders inside go up whole; files linked from them follow.
      for (const e of [...this.entries.values()])
        if (join(e.folder, e.shelf) === dir) await this.moveInto(e.id, parent)
      for (const sub of this.allFolders().filter((f) => dirname(f) === dir))
        await this.moveFolder(sub, parent)
      const at = join(this.root, dir)
      const assets = join(at, 'assets')
      const left = await this.fs.list(assets)
      if (left.length) {
        const into = join(this.root, parent.split('/')[0] ?? '', 'assets')
        await this.fs.mkdir(into)
        for (const f of left) {
          if (f.kind !== 'file') continue
          const dot = f.name.lastIndexOf('.')
          const target = await this.freePath(
            into,
            dot > 0 ? f.name.slice(0, dot) : f.name,
            dot > 0 ? f.name.slice(dot) : '',
          )
          await this.fs.rename(join(assets, f.name), target)
          await this.relink(join(assets, f.name), target)
        }
      }
      // What is still inside is no entry: a text file, a board, a second file with an entry's
      // id. It goes to the trash with the folder, never away for good.
      const empty = await holdsNoFiles(this.fs, at)
      if (empty) await this.fs.remove(at)
      else {
        const trashed = await trashPath(this.fs, at)
        await this.fs.mkdir(dirname(trashed))
        await this.fs.rename(at, trashed)
        await noteTrashed(this.fs, trashed, at)
      }
    }
    delete this.orders[dir]
    for (const k of Object.keys(this.orders)) if (k.startsWith(`${dir}/`)) delete this.orders[k]
    const up = this.orders[parent]
    if (up?.order) up.order = up.order.filter((k) => k !== `f:${basename(dir)}`)
    await this.saveOrder()
    await this.scan()
  }

  /** A copy of the entry beside it, with its fields, notes and files; a new id. */
  async duplicate(id: string, name: string): Promise<Entry> {
    const e = this.require(id)
    id = e.id
    const data: Record<string, unknown> = { ...e.data }
    delete data.id
    delete data.type
    delete data.created
    delete data.locked
    // A copy is the writer's: the template's slot stays with the entry it made
    // (docs/templates/README.md, “Slots”).
    delete data.slot
    if (e.data.name !== undefined) data.name = name
    if (e.kind === 'language') delete data.code
    delete data.canvas
    const copy = await this.create(e.kind, name, data, {
      ...(e.folder ? { folder: e.folder, shelf: e.shelf } : { root: true }),
    })
    // A whiteboard's copy has a canvas of its own, with the same cards.
    if (e.kind === 'whiteboard') {
      const cards = await this.textAt(whiteboardFile(e))
      if (cards !== null) await this.fs.write(whiteboardFile(copy), cards)
    }
    const order = this.orders[join(e.folder, e.shelf)]?.order
    if (order) {
      const i = order.indexOf(`e:${id}`)
      if (i >= 0) order.splice(i + 1, 0, `e:${copy.id}`)
      await this.saveOrder()
    }
    return e.body ? this.update(copy.id, {}, e.body) : copy
  }

  // ---------------------------------------------------------------- order

  /** A folder's sort and own order ('' for the root). */
  orderOf(dir: string): FolderOrder {
    return this.orders[dir] ?? {}
  }

  /** Changes a folder's sort, direction, folders first, or own order. */
  async setOrder(dir: string, patch: FolderOrder): Promise<void> {
    const next = { ...this.orders[dir], ...patch }
    for (const k of Object.keys(next) as (keyof FolderOrder)[])
      if (next[k] === undefined) delete next[k]
    this.orders[dir] = next
    await this.saveOrder()
  }

  /** Sorts every folder, and the root, the same way. */
  async sortAll(sort: WorldSort): Promise<void> {
    for (const dir of ['', ...this.allFolders()]) this.orders[dir] = { ...this.orders[dir], sort }
    await this.saveOrder()
  }

  private async readOrder() {
    try {
      const raw = JSON.parse(await this.fs.read(join(this.root, ORDER_FILE))) as unknown
      this.orders = raw && typeof raw === 'object' ? (raw as Record<string, FolderOrder>) : {}
    } catch {
      this.orders = {}
    }
  }

  private async saveOrder() {
    for (const [k, v] of Object.entries(this.orders))
      if (!Object.keys(v).length) delete this.orders[k]
    await this.fs.write(join(this.root, ORDER_FILE), `${JSON.stringify(this.orders, null, 2)}\n`)
  }

  /** Keeps the orders of a moved or renamed folder, and of the folders inside it. */
  private renameOrders(from: string, to: string) {
    const next: Record<string, FolderOrder> = {}
    for (const [k, v] of Object.entries(this.orders)) {
      if (k === from) next[to] = v
      else if (k.startsWith(`${from}/`)) next[`${to}${k.slice(from.length)}`] = v
      else next[k] = v
    }
    this.orders = next
  }

  /** A folder that changed parents leaves the old one's own order and joins the new one's. */
  private placeInOrder(fromParent: string, toParent: string, was: string, now: string) {
    const old = this.orders[fromParent]
    if (old?.order) old.order = old.order.filter((k) => k !== was)
    const into = this.orders[toParent]
    if (into?.order && !into.order.includes(now)) into.order.push(now)
  }

  /** Entries whose folder now sits under another kind take that kind. */
  private async retype(ids: string[]) {
    if (this.carnet) return
    for (const id of ids) {
      const e = this.entries.get(id)
      if (!e) continue
      const kindFolder = !!e.folder && this.isKindFolder(e.folder)
      const want = kindFolder ? kindOf(undefined, e.folder) : 'custom'
      // Diagrams and mind maps stay pages in the writer's own folders.
      if (e.kind === want || (!kindFolder && isPageKind(e.kind))) continue
      await this.update(id, { type: want })
    }
  }

  /** Files that moved from one place to another stay linked from the entries and boards. */
  private async relink(from: string, to: string) {
    const moved = (p: string) =>
      p === from || p.startsWith(`${from}/`) ? `${to}${p.slice(from.length)}` : p
    for (const e of [...this.entries.values()]) {
      if (!e.media.some((m) => moved(m) !== m)) continue
      const cover = typeof e.data.cover_image === 'string' ? e.data.cover_image : undefined
      await this.update(e.id, {
        media: e.media.map(moved),
        ...(cover && moved(cover) !== cover ? { cover_image: moved(cover) } : {}),
      })
    }
    for (const b of this.boards) {
      if (!b.items.some((i) => moved(i.file) !== i.file)) continue
      await this.saveBoard({ ...b, items: b.items.map((i) => ({ ...i, file: moved(i.file) })) })
    }
  }

  // ---------------------------------------------------------------- media

  /** Saves a file beside the entries of a kind, or in Media for boards, and returns its path. */
  async addFile(folder: string, name: string, data: Uint8Array): Promise<string> {
    const dir = join(this.root, folder, 'assets')
    await this.fs.mkdir(dir)
    const dot = name.lastIndexOf('.')
    const stem = safeTitle(dot > 0 ? name.slice(0, dot) : name)
    const ext = dot > 0 ? name.slice(dot).toLowerCase() : ''
    const path = await this.freePath(dir, stem, ext)
    await this.fs.writeBytes(path, data)
    return path
  }

  async addMedia(id: string, name: string, data: Uint8Array): Promise<Entry> {
    const e = this.require(id)
    const path = await this.addFile(e.folder, name, data)
    return this.update(id, { media: [...e.media, path] })
  }

  /**
   * Makes a media board in `Media/`, or in a Carnet where the writer is (`folder`, a path under
   * the root; the root by default).
   */
  async createBoard(name: string, links: string[] = [], folder?: string): Promise<MediaBoard> {
    const dir = join(this.root, folder ?? (this.carnet ? '' : 'Media'))
    await this.fs.mkdir(dir)
    const path = await this.freePath(dir, safeTitle(name), '.board.json')
    const board: MediaBoard = { id: newId(), name, path, links, items: [] }
    await this.saveBoard(board)
    this.boards.push(board)
    return board
  }

  async saveBoard(board: MediaBoard): Promise<void> {
    const { path, ...rest } = board
    await this.fs.write(path, `${JSON.stringify(rest, null, 2)}\n`)
    const i = this.boards.findIndex((b) => b.id === board.id)
    if (i >= 0) this.boards[i] = board
  }

  async addToBoard(boardId: string, name: string, data: Uint8Array): Promise<MediaBoard> {
    const board = this.boards.find((b) => b.id === boardId)
    if (!board) throw new Error(`Unknown board: ${boardId}`)
    const file = await this.addFile('Media', name, data)
    const item: MediaItem = {
      id: newId(),
      file,
      caption: name.replace(/\.[^.]+$/, ''),
      type: mediaType(name),
    }
    const next = { ...board, items: [...board.items, item] }
    await this.saveBoard(next)
    return next
  }

  // ---------------------------------------------------------------- style sheet

  private async readStyle() {
    const p = join(this.root, STYLE_FILE)
    if (!(await this.fs.exists(p))) {
      this.style = []
      return
    }
    const { data } = parseFile(await this.fs.read(p))
    this.style = Array.isArray(data.words)
      ? (data.words as Partial<StyleRule>[])
          .filter((r) => typeof r?.word === 'string' && r.word)
          .map((r) => ({
            word: r.word!,
            kind: (['invented', 'spelling', 'capitals', 'fixed'] as const).includes(
              r.kind as StyleKind,
            )
              ? (r.kind as StyleKind)
              : 'invented',
            ...(r.note ? { note: r.note } : {}),
          }))
      : []
  }

  async saveStyle(rules: StyleRule[]): Promise<void> {
    const sorted = [...rules].sort((a, b) => a.word.localeCompare(b.word))
    const body =
      'Invented words, preferred spellings, capitals and names that must never change. Shiro and the spellchecker read this list.\n'
    await this.fs.mkdir(this.root)
    await this.fs.write(join(this.root, STYLE_FILE), serializeFile({ words: sorted }, body))
    this.style = sorted
  }

  /** A code for a language of this name that no other language uses. */
  private freeCode(name: string, self?: string): string {
    return freeLanguageCode(
      name,
      this.list('language')
        .filter((e) => e.id !== self)
        .map((e) => languageCode(e)),
    )
  }

  /** The invented languages, with their lexicons, for the spellchecker and look-ups. */
  languages(): LanguageWords[] {
    return this.list('language').map(languageWords)
  }

  /** Words the spellchecker accepts: names, aliases, the style sheet and loanwords. */
  knownWords(): string[] {
    const out = new Set<string>()
    const add = (s: string) => s.split(/[\s-]+/).forEach((w) => w && out.add(w))
    for (const e of this.entries.values()) {
      if (isPageKind(e.kind)) continue
      add(e.name)
      e.aliases.forEach(add)
    }
    for (const r of this.style) add(r.word)
    for (const e of this.list('language')) loanWords(e).forEach(add)
    return [...out]
  }

  // ---------------------------------------------------------------- helpers

  private async freePath(dir: string, stem: string, ext: string, current?: string) {
    // The entry's own file under other capitals is its own: a Mac or Windows disk says "anna.md"
    // exists when asked for "Anna.md".
    const same = (a: string, b?: string) =>
      b !== undefined && a.toLowerCase().normalize('NFC') === b.toLowerCase().normalize('NFC')
    let path = join(dir, `${stem}${ext}`)
    for (let i = 2; (await this.fs.exists(path)) && !same(path, current); i++)
      path = join(dir, `${stem} ${i}${ext}`)
    return path
  }

  /** Where a path under the root sits: its folder, and the shelf inside it ('' and '' at the root). */
  private place(path: string): { folder: string; shelf: string } {
    const parts = this.pathUnder(path).split('/')
    if (parts.length < 2) return { folder: '', shelf: '' }
    return { folder: parts[0] ?? '', shelf: parts.slice(1, -1).join('/') }
  }

  private noteDir(folder: string, shelf: string) {
    const set = this.dirs.get(folder) ?? new Set<string>()
    this.dirs.set(folder, set)
    for (let s = shelf; s; s = dirname(s)) set.add(s)
  }

  private require(id: string): Entry {
    const e = this.get(id)
    if (!e) throw new Error(`Unknown entry: ${id}`)
    return e
  }
}

const IMAGES = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico', 'apng']

/** What a file is, from its name: anything that is not a picture, clip, recording or PDF is a file. */
export function mediaType(name: string): MediaItem['type'] {
  const ext = fileExtension(name)
  if (IMAGES.includes(ext)) return 'image'
  if (['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video'
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'].includes(ext)) return 'audio'
  if (ext === 'pdf') return 'pdf'
  return 'file'
}

/**
 * An entry's main image, its portrait for a character: the first image among its files. None when
 * `image_view` is `none`, set when images were dropped on the entry's page rather than on its
 * portrait: they are files it holds, until one is made the main image.
 */
export function mainImage(e: Pick<Entry, 'media' | 'data'>): string | undefined {
  if (e.data.image_view === 'none') return undefined
  const cover = coverImage(e)
  return e.media.find((p) => p !== cover && mediaType(p) === 'image')
}

/**
 * The entry's cover (docs/world/pictures.md, "Cover"): a wide picture across the top of its page,
 * behind the portrait, as on a profile. One of its files, named by `cover_image`; it is neither its
 * main image nor shown among its files. None when that file is no longer among them.
 */
export function coverImage(e: Pick<Entry, 'media' | 'data'>): string | undefined {
  const c = e.data.cover_image
  return typeof c === 'string' && e.media.includes(c) && mediaType(c) === 'image' ? c : undefined
}

/** Which part of the cover shows, from its top (0) to its bottom (100): the middle by default. */
export function coverAt(e: Pick<Entry, 'data'>): number {
  const y = e.data.cover_y
  return typeof y === 'number' && Number.isFinite(y)
    ? Math.min(100, Math.max(0, Math.round(y)))
    : 50
}

/** Whether a folder path is `dir` or inside it. */
function under(path: string, dir: string): boolean {
  return path === dir || path.startsWith(`${dir}/`)
}

/** Folders the scan does not read as folders or shelves: hidden ones and media. */
/** Whether a folder holds only folders, all the way down (and folder ids, which are made again). */
async function holdsNoFiles(fs: VaultFs, at: string): Promise<boolean> {
  for (const x of await fs.list(at)) {
    if (x.kind === 'file' && x.name !== FOLDER_ID_FILE) return false
    if (x.kind === 'dir' && !(await holdsNoFiles(fs, join(at, x.name)))) return false
  }
  return true
}

/**
 * A Carnet's Inbox, at its root: Shiro's captures wait there (`type: capture`) and have their own
 * place in the rail. Any other page in it is the writer's, a folder named Inbox being common.
 */
const CARNET_INBOX = 'Inbox'

/**
 * The id a file gives itself in its front matter: Shiro's, or a number another app wrote (a
 * Zettelkasten's `id: 202301011200`), which is kept as it is and read as its digits.
 */
function ownId(v: unknown): string | null {
  if (typeof v === 'string' && v) return v
  return typeof v === 'number' && Number.isFinite(v) ? String(v) : null
}

/** Files beside the pages that a scan does not read: pictures, sound, documents, canvases. */
const ATTACHMENT =
  /\.(png|jpe?g|gif|webp|avif|svg|bmp|heic|pdf|mp3|m4a|wav|ogg|flac|mp4|mov|webm|mkv|canvas|txt|csv|zip|docx?|xlsx?|pptx?|epub)$/i

function skipped(name: string): boolean {
  return name.startsWith('.') || name === 'assets'
}

function strings(v: unknown): string[] {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string' && !!x.trim())
  return typeof v === 'string' && v.trim() ? [v] : []
}

function relations(v: unknown): Relation[] {
  if (!Array.isArray(v)) return []
  return v
    .map((r: unknown) => {
      if (!r || typeof r !== 'object') return null
      const o = r as Record<string, unknown>
      const to = typeof o.to === 'string' ? o.to.replace(/^\[\[|\]\]$/g, '') : ''
      if (!to) return null
      const kind = typeof o.kind === 'string' ? o.kind : ''
      const pos = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
      const from = pos(o.from) ?? pos(o.since)
      const until = pos(o.until)
      return { to, kind, ...(from ? { from } : {}), ...(until ? { until } : {}) }
    })
    .filter((r): r is Relation => !!r)
}
