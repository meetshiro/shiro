import * as Y from 'yjs'
import { onlySuggestions } from '../critic'
import { isCarnetPage } from '../project'
import { COMMENTS_FILE } from '../review'
import { dirname, FOLDER_ID_FILE, MemoryFs, type VaultEntry, type VaultFs } from '../vault/fs'
import { readFolderId } from '../vault/vault'
import { keyedEntryIn, parseKeyedItemKey, textsOf } from './doc'
import { keyedFormat, splitKeyed } from './keyed'
import { touchedBy, type LiveText } from './live'

/**
 * Collaborator roles (spec section 12, Review and collaboration). The owner of a cloud project
 * invites people with a role:
 *
 * - a viewer reads;
 * - a commenter reads and comments;
 * - an editor comments and suggests changes, which wait as proposals until someone who may edit
 *   applies them;
 * - a co-author edits fully, as the owner does.
 *
 * A role is set for the whole book and may be changed per chapter: a beta reader may comment on
 * chapter three only, a co-author may write one chapter and read the rest. A chapter is a folder in
 * Manuscript, named by its stable id (`FOLDER_ID_FILE` inside it), so its role follows it when it
 * is renamed or reordered; a folder without an id has the book's role. Viewers and commenters
 * need no paid plan, and do not count against the co-authors a project may have.
 */
export type MemberRole = 'coauthor' | 'editor' | 'commenter' | 'viewer'
export type ProjectRole = 'owner' | MemberRole

/** From the most to the least access, as the role menus list them. */
export const MEMBER_ROLES: readonly MemberRole[] = ['coauthor', 'editor', 'commenter', 'viewer']

/** Per-chapter roles: the chapter folder's stable id, and the role there. */
export type ChapterRoles = Record<string, MemberRole>

/** Where each chapter is now: folder path in Manuscript to the folder's stable id. */
export type Folders = ReadonlyMap<string, string>
const NO_FOLDERS: Folders = new Map()

/** Where a writer stands in a project: their role for the book, and any chapter that differs. */
export interface ProjectAccess {
  role: ProjectRole
  chapters?: ChapterRoles
  /**
   * The name the writer's readings carry (`by: writer:<name>`) and their history entries:
   * their display name, else the part of their email before the @. A commenter may add and
   * remove their own marks (docs/analysis section 5.5).
   */
  name?: string
  /**
   * The project is a Carnet (docs/specs/2026-12-06-carnet.md): pages in folders, no chapters, so
   * an editor suggests on any page rather than only in the manuscript and notes.
   */
  carnet?: boolean
}

/** Co-authors and editors per project, besides the owner. */
export const MAX_COAUTHORS = 5
/** Viewers and commenters per project. */
export const MAX_READERS = 25

/** Proposals from agents and editors, waiting for someone who may edit (AI spec section 7). */
export const PROPOSALS_DIR = '.shiro/proposals'

const RANK: Record<ProjectRole, number> = {
  viewer: 0,
  commenter: 1,
  editor: 2,
  coauthor: 3,
  owner: 4,
}

export const isMemberRole = (r: unknown): r is MemberRole =>
  typeof r === 'string' && (MEMBER_ROLES as readonly string[]).includes(r)

const under = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`)

/** Chapter roles as sent by a client: folder ids, known roles only. */
export function chapterRoles(x: unknown): ChapterRoles {
  const out: ChapterRoles = {}
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out
  for (const [k, v] of Object.entries(x).slice(0, 500))
    if (/^[\w-]{1,64}$/.test(k) && isMemberRole(v)) out[k] = v
  return out
}

/** Where each chapter of a project document is, from the id files in Manuscript. */
export function docFolders(doc: Y.Doc): Folders {
  const out = new Map<string, string>()
  for (const [path, text] of textsOf(doc).entries()) {
    if (!path.startsWith('Manuscript/') || !path.endsWith(`/${FOLDER_ID_FILE}`)) continue
    const id = readFolderId(text.toString())
    if (id) out.set(dirname(path), id)
  }
  return out
}

/** Where scene alternatives live (alternatives.ts, which this module cannot import). */
const ALT_DIR = '.shiro/alternatives'
/** This device's own files (recovery copies, the search cache): the shared layer never sends them. */
const LOCAL = /^\.shiro\/cache(\/|$)/
/** The writer's own files among those a role keeps aside: they must outlive the session. */
const OWN = /^\.shiro\/(stash\.json$|snapshots(\/|$))/
const isAlt = (path: string) => path.startsWith(`${ALT_DIR}/`)
const SCENE_ID = /^---\r?\n(?:[\s\S]*?\n)?id:[ \t]*['"]?([^'"\s]+)/

/**
 * The chapters with each scene's alternatives folder too: a role per chapter applies to a scene's
 * alternatives as to the scene. `files` are paths and texts (only a scene's first lines count).
 */
export function withAlternatives(folders: Folders, files: Iterable<[string, string]>): Folders {
  const out = new Map(folders)
  for (const [path, text] of files) {
    if (!path.startsWith('Manuscript/') || !path.endsWith('.md')) continue
    const id = SCENE_ID.exec(text.slice(0, 4000))?.[1]
    if (!id) continue
    for (let d = dirname(path); d; d = dirname(d)) {
      const f = folders.get(d)
      if (f) {
        out.set(`${ALT_DIR}/${encodeURIComponent(id)}`, f)
        break
      }
    }
  }
  return out
}

function docTexts(doc: Y.Doc): [string, string][] {
  const out: [string, string][] = []
  for (const [path, text] of textsOf(doc).entries())
    if (path.startsWith('Manuscript/') && path.endsWith('.md')) out.push([path, text.toString()])
  return out
}

/** The role that applies to one path: the closest chapter with its own role, else the book's. */
export function roleAt(a: ProjectAccess, path: string, folders: Folders = NO_FOLDERS): ProjectRole {
  if (a.role === 'owner') return 'owner'
  const roles = a.chapters ?? {}
  for (let d = path; d && folders.size; d = dirname(d)) {
    const id = folders.get(d)
    if (id && roles[id]) return roles[id]
  }
  return a.role
}

/** The most a writer may do anywhere in the project. */
export function topRole(a: ProjectAccess): ProjectRole {
  let top = a.role
  for (const r of Object.values(a.chapters ?? {})) if (RANK[r] > RANK[top]) top = r
  return top
}

export const atLeast = (r: ProjectRole, min: ProjectRole) => RANK[r] >= RANK[min]
export const canEdit = (r: ProjectRole) => atLeast(r, 'coauthor')
export const canSuggest = (r: ProjectRole) => atLeast(r, 'editor')
export const canComment = (r: ProjectRole) => atLeast(r, 'commenter')

/** A seat: editors and co-authors need the owner on Shiro Cloud, and count against the limit. */
export const isSeat = (a: ProjectAccess) => canSuggest(topRole(a))

/** Whether the writer edits everything, so nothing they write needs checking. */
export const editsAll = (a: ProjectAccess) =>
  canEdit(a.role) && Object.values(a.chapters ?? {}).every(canEdit)

/** Whether the writer may change this file in the shared document. */
export function mayWrite(a: ProjectAccess, path: string, folders: Folders = NO_FOLDERS): boolean {
  if (canEdit(roleAt(a, path, folders))) return true
  const top = topRole(a)
  if (path === COMMENTS_FILE) return canComment(top)
  if (under(path, PROPOSALS_DIR)) return canSuggest(top)
  return false
}

/** Whether the writer may move or remove this file or folder, with all it holds. */
export function mayWriteTree(
  a: ProjectAccess,
  path: string,
  folders: Folders = NO_FOLDERS,
): boolean {
  if (!mayWrite(a, path, folders)) return false
  const roles = a.chapters ?? {}
  return [...folders].every(
    ([f, id]) => !f.startsWith(`${path}/`) || !roles[id] || canEdit(roles[id]),
  )
}

/**
 * Whether the writer may suggest in this file, though not edit it: a scene or note of a chapter
 * where their role is editor, or any page of a Carnet. Such a change must be suggestions only
 * (`onlySuggestions`).
 */
export function maySuggestIn(
  a: ProjectAccess,
  path: string,
  folders: Folders = NO_FOLDERS,
): boolean {
  const role = roleAt(a, path, folders)
  return (
    canSuggest(role) &&
    !canEdit(role) &&
    (a.carnet ? isCarnetPage(path) : /^(Manuscript|Notes)\/.+\.md$/.test(path))
  )
}

/** Folders: the writer's own areas, and the folders that hold them. */
function mayWriteDir(a: ProjectAccess, path: string, folders: Folders): boolean {
  if (mayWrite(a, path, folders)) return true
  const top = topRole(a)
  const roles = a.chapters ?? {}
  const areas = [
    ...(canComment(top) ? [COMMENTS_FILE] : []),
    ...(canSuggest(top) ? [PROPOSALS_DIR] : []),
    ...[...folders].filter(([, id]) => roles[id] && canEdit(roles[id])).map(([f]) => f),
  ]
  return areas.some((x) => x.startsWith(`${path}/`))
}

// ---------------------------------------------------------------- readings (docs/analysis 5.5)

const LEDGER = /^\.shiro\/ledger\/([^/]+)\.json$/
export const FINDINGS_FILE = '.shiro/findings.json'

/** Where each scene is, by id: Manuscript paths and texts (only a scene's first lines count). */
export function scenePaths(files: Iterable<[string, string]>): Map<string, string> {
  const out = new Map<string, string>()
  for (const [path, text] of files) {
    if (!path.startsWith('Manuscript/') || !path.endsWith('.md')) continue
    const id = SCENE_ID.exec(text.slice(0, 4000))?.[1]
    if (id) out.set(id, path)
  }
  return out
}

/**
 * The file whose role a ledger file takes: a scene's ledger its scene's, a chapter's its folder's,
 * the book's and the entries' the book's own (`.shiro/`). Null for a path that is no ledger.
 */
export function ledgerOwner(
  path: string,
  scenes: ReadonlyMap<string, string>,
  folders: Folders,
): string | null {
  const m = LEDGER.exec(path)
  if (!m) return null
  const scope = m[1]!
  const ch = /^chapter-(.+)$/.exec(scope)
  if (ch) {
    for (const [dir, id] of folders) if (id === ch[1]) return dir
    return path
  }
  if (scope === 'book' || scope.startsWith('entry-')) return path
  return scenes.get(scope) ?? path
}

/** A reading a commenter may add or remove: their own mark on a passage. */
function ownMark(a: ProjectAccess, r: Record<string, unknown> | null): boolean {
  if (!r) return true
  return !!a.name && r.by === `writer:${a.name}` && r.subject === 'passage'
}

/**
 * Whether the writer may change one entry of a keyed file from `before` to `after` (either null
 * when absent): the per-reading rules of section 5.5.
 *
 * - Editors and co-authors of a scene do everything in its ledger: run analyzers, Keep, Reject,
 *   Mark, Record a fact.
 * - A commenter adds and removes their own marks, and proposes a finding's dismissal.
 * - A viewer does nothing.
 */
export function mayWriteEntry(
  a: ProjectAccess,
  path: string,
  coll: number,
  before: Record<string, unknown> | null,
  after: Record<string, unknown> | null,
  scenes: ReadonlyMap<string, string>,
  folders: Folders = NO_FOLDERS,
): boolean {
  const owner = ledgerOwner(path, scenes, folders)
  if (owner !== null) {
    const role = roleAt(a, owner, folders)
    if (canSuggest(role)) return true
    if (!canComment(role)) return false
    return ownMark(a, before) && ownMark(a, after)
  }
  if (path === FINDINGS_FILE) {
    if (canEdit(roleAt(a, path, folders))) return true
    // Collection 1 is `proposed`: a commenter's proposal of a dismissal, in their name.
    const own = (x: Record<string, unknown> | null) => !x || (!!a.name && x.by === a.name)
    return coll === 1 && canComment(topRole(a)) && own(before) && own(after)
  }
  return mayWrite(a, path, folders)
}

/**
 * Whether the writer may change a keyed file's top-level properties, mark it as keyed, or set
 * its time: what holds no reading. A commenter may start a scene's ledger for their marks.
 */
function mayWriteKeyedFile(
  a: ProjectAccess,
  path: string,
  scenes: ReadonlyMap<string, string>,
  folders: Folders,
  prop?: string,
): boolean {
  const owner = ledgerOwner(path, scenes, folders)
  if (owner !== null) {
    const role = roleAt(a, owner, folders)
    if (canSuggest(role)) return true
    return canComment(role) && (prop === undefined || prop === 'v' || prop === 'scope')
  }
  if (path === FINDINGS_FILE)
    return (
      canEdit(roleAt(a, path, folders)) ||
      (canComment(topRole(a)) && (prop === undefined || prop === 'v'))
    )
  return mayWrite(a, path, folders)
}

/**
 * Whether the writer may change a keyed file from one text to another, entry by entry (RoleFs,
 * on the device). Null when either text is not a keyed file Shiro can read.
 */
export function keyedWriteAllowed(
  a: ProjectAccess,
  path: string,
  before: string | null,
  after: string,
  scenes: ReadonlyMap<string, string>,
  folders: Folders = NO_FOLDERS,
): boolean | null {
  const f = keyedFormat(path)
  if (!f) return null
  const was = before === null ? { meta: {}, entries: [] } : splitKeyed(f, before)
  const now = splitKeyed(f, after)
  if (!was || !now) return null
  const k = (e: { coll: number; key: string }) => `${e.coll}\u0000${e.key}`
  const old = new Map(was.entries.map((e) => [k(e), e]))
  const next = new Map(now.entries.map((e) => [k(e), e]))
  for (const key of new Set([...old.keys(), ...next.keys()])) {
    const x = old.get(key)?.value ?? null
    const y = next.get(key)?.value ?? null
    if (JSON.stringify(x) === JSON.stringify(y)) continue
    const coll = (old.get(key) ?? next.get(key))!.coll
    if (!mayWriteEntry(a, path, coll, x, y, scenes, folders)) return false
  }
  for (const prop of new Set([...Object.keys(was.meta), ...Object.keys(now.meta)]))
    if (
      JSON.stringify(was.meta[prop]) !== JSON.stringify(now.meta[prop]) &&
      !mayWriteKeyedFile(a, path, scenes, folders, prop)
    )
      return false
  return true
}

/**
 * Whether an update from this writer changes only what their role allows (the server's check on
 * every update from a viewer, commenter, editor or chapter co-author). The update is tried on a
 * copy of the document; one that cannot be applied in full yet is refused too. Each file it
 * touches must be the writer's both where the chapters were before and where they are after, so
 * nobody takes a file out of a chapter they may not change, or moves a chapter's id to gain one.
 *
 * A text is checked where it is (`textsOf`), before and after: its key says nothing of that once
 * texts stay in place. Every text the update gives another path must be the writer's at both
 * paths, whether the update names it or not, so a file made at a name another text holds cannot
 * push that text aside.
 */
export function updateAllowed(doc: Y.Doc, update: Uint8Array, a: ProjectAccess): boolean {
  if (editsAll(a)) return true
  const quick = quickAllowed(doc, update, a)
  if (quick !== null) return quick
  const probe = new Y.Doc()
  Y.applyUpdate(probe, Y.encodeStateAsUpdate(doc))
  // Where each text is before the update, by key: the copy's index follows the copy.
  const placed = new Map<string, string>()
  for (const [path, key] of textsOf(probe).keys()) placed.set(key, path)
  let before = docFolders(probe)
  const touched: { root: string | undefined; path: string | null }[] = []
  probe.on('afterTransaction', (tr: Y.Transaction) => {
    for (const [type, keys] of tr.changed) {
      // Up to the project's maps: the file a change belongs to is the key under them.
      let t: Y.AbstractType<unknown> = type as Y.AbstractType<unknown>
      let key: string | null = null
      while (t._item) {
        key = t._item.parentSub
        t = t._item.parent as Y.AbstractType<unknown>
      }
      const root = [...probe.share].find(([, v]) => v === t)?.[0]
      const paths = t === type ? [...keys] : [key]
      for (const path of paths) touched.push({ root, path })
    }
  })
  try {
    Y.applyUpdate(probe, update)
  } catch {
    return false
  }
  if (probe.store.pendingStructs || probe.store.pendingDs) return false
  let after = docFolders(probe)
  const texts = textsOf(probe)
  // A scene's alternatives take its chapter's role: read where the touched texts are and were.
  const alt = (t: { root: string | undefined; path: string | null }) =>
    t.path !== null &&
    (t.root === 'files' || t.root === 'places'
      ? [placed.get(t.path), texts.pathOf(t.path)].some((p) => p !== undefined && isAlt(p))
      : isAlt(t.path))
  if (touched.some(alt)) {
    before = withAlternatives(before, docTexts(doc))
    after = withAlternatives(after, docTexts(probe))
  }
  const keyedFile = (root: string | undefined, path: string) =>
    root === 'keyed' || root === 'keyedMeta' || root === 'keyedItems'
      ? path.split('\u0000')[0]!
      : root === 'mtimes' && keyedFormat(path)
        ? path
        : null
  let scenesBefore: Map<string, string> | null = null
  let scenesAfter: Map<string, string> | null = null
  const scenesOf = () => {
    scenesBefore ??= scenePaths(docTexts(doc))
    scenesAfter ??= scenePaths(docTexts(probe))
    return { b: scenesBefore, a: scenesAfter }
  }
  // May the writer change the file at this path, where the chapters were and where they are.
  const whole = (path: string) => mayWrite(a, path, before) && mayWrite(a, path, after)
  // Texts that are at another path now, were given one or lost theirs: a move, a new file, a
  // removed one, or a text another one took the name of. Each is the writer's at both paths.
  const movedKeys = new Set<string>()
  for (const [path, key] of texts.keys()) {
    const old = placed.get(key)
    if (old === path) continue
    movedKeys.add(key)
    if (!whole(path) || (old !== undefined && !whole(old))) return false
  }
  for (const [key, old] of placed)
    if (texts.pathOf(key) === undefined) {
      movedKeys.add(key)
      if (!whole(old)) return false
    }
  return touched.every(({ root, path }) => {
    if (path === null) return false
    // A text, by its key. One that moved was decided above; one with no place before or after
    // is no file, and nothing a role writes.
    if (root === 'files' || root === 'places') {
      if (movedKeys.has(path)) return true
      const at = texts.pathOf(path)
      if (at === undefined) return false
      if (whole(at)) return true
      // Suggestions in a scene from a writer who may suggest there: the text, rejected, is as it was.
      if (root !== 'files' || !maySuggestIn(a, at, before) || !maySuggestIn(a, at, after))
        return false
      const now = texts.get(at)?.toString()
      const then = textsOf(doc).get(at)?.toString()
      return then !== undefined && now !== undefined && onlySuggestions(then, now)
    }
    const kf = keyedFile(root, path)
    if (kf !== null) {
      const perReading = LEDGER.test(kf) || kf === FINDINGS_FILE
      if (!perReading && mayWrite(a, kf, before) && mayWrite(a, kf, after)) return true
      const sc = scenesOf()
      if (root === 'keyedItems') {
        const p = parseKeyedItemKey(path)
        if (!p) return false
        const x = keyedEntryIn(doc, p.path, p.coll, p.key)
        const y = keyedEntryIn(probe, p.path, p.coll, p.key)
        return (
          mayWriteEntry(a, p.path, p.coll, x, y, sc.b, before) &&
          mayWriteEntry(a, p.path, p.coll, x, y, sc.a, after)
        )
      }
      const prop = root === 'keyedMeta' ? path.slice(kf.length + 1) : undefined
      return (
        mayWriteKeyedFile(a, kf, sc.b, before, prop) && mayWriteKeyedFile(a, kf, sc.a, after, prop)
      )
    }
    if (root === 'dirs') return mayWriteDir(a, path, before) && mayWriteDir(a, path, after)
    if (root === 'blobs' || root === 'mtimes' || root === 'canvases') {
      if (whole(path)) return true
      // The time of a scene a writer who may suggest there just suggested in.
      return root === 'mtimes' && maySuggestIn(a, path, before) && maySuggestIn(a, path, after)
    }
    // A canvas's cards and arrows are keyed by the canvas's path, a NUL, and their id.
    if (root === 'canvasNodes' || root === 'canvasEdges') {
      const file = path.slice(0, path.indexOf('\u0000'))
      return !!file && mayWrite(a, file, before) && mayWrite(a, file, after)
    }
    return false
  })
}

/** The maps whose keys are file paths. */
const FILE_ROOTS = new Set(['blobs', 'mtimes', 'canvases'])

/**
 * `updateAllowed` without copying the document, for the common case: an update that changes
 * files and moves no chapter (no folder id, no folder), each file one the writer may write.
 * Live editing sends one such update every half second or so while someone types, and the copy
 * costs as much as the whole book. Null when it cannot tell, or when suggestions need the text
 * as it would be after the update: the copy decides then. So does it for an update that makes,
 * removes or moves a text: where every text is afterwards is read from the copy.
 */
function quickAllowed(doc: Y.Doc, update: Uint8Array, a: ProjectAccess): boolean | null {
  const touched = touchedBy(doc, update)
  if (!touched) return null
  const folders = docFolders(doc)
  const texts = textsOf(doc)
  for (const { root, path, inside } of touched) {
    if (path === null) return false
    let file: string
    if (root === 'places') return null
    if (root === 'files') {
      // Typing in a text: decided where the text is.
      if (!inside) return null
      const at = texts.pathOf(path)
      if (at === undefined) return null
      file = at
    } else if (root && FILE_ROOTS.has(root)) file = path
    else if (
      root === 'canvasNodes' ||
      root === 'canvasEdges' ||
      root === 'keyedMeta' ||
      root === 'keyedItems'
    )
      file = path.slice(0, Math.max(0, path.indexOf('\u0000')))
    else if (root === 'keyed') file = path
    else if (root === 'dirs') return null
    else return false
    if (!file || file.endsWith(FOLDER_ID_FILE)) return null
    // A scene's alternatives take its chapter's role: the copy finds the chapter.
    if (isAlt(file) && !editsAll(a)) return null
    // Readings and findings are decided one by one, from the document after the update.
    if (LEDGER.test(file) || file === FINDINGS_FILE) return null
    if (mayWrite(a, file, folders)) continue
    if (root !== 'canvasNodes' && root !== 'canvasEdges' && maySuggestIn(a, file, folders))
      return null
    return false
  }
  return true
}

/**
 * What a writer may change on the Board, from their role at each place in the book; reading,
 * filtering and arranging the view stay open to everyone. It follows the files each change
 * writes, as the server checks them:
 *
 * - a scene's details, beats and story time are in its file, so they need its chapter;
 * - reordering a chapter renumbers every file in it, so a move needs both chapters whole;
 * - the trash, new chapters, the project's labels, statuses, plotlines, collections and locks,
 *   and whiteboards (the book's planning boards, in its World) need the book's own role;
 * - renaming a label or a status rewrites every scene that has it, so it needs the whole book.
 */
export interface BoardRights {
  /** Something somewhere: false for viewers, commenters and editors of the whole book. */
  any: boolean
  /** The book's own files: new chapters, the project's settings, the trash, whiteboards. */
  book: boolean
  /** Every file of the book, for changes that reach into every chapter. */
  all: boolean
  /** A scene's (or note's) own file, by path. */
  scene(path: string): boolean
  /** A chapter or folder with all it holds, by path, as reordering it rewrites. */
  folder(path: string): boolean
  /** Moving a scene from one folder to another (or within one), by the folders' paths. */
  move(from: string, to: string): boolean
  /** Sending a scene to the trash. */
  trash(path: string): boolean
}

export function boardRights(a: ProjectAccess, folders: Folders = NO_FOLDERS): BoardRights {
  const folder = (path: string) => mayWriteTree(a, path, folders)
  return {
    any: canEdit(topRole(a)),
    book: canEdit(a.role),
    all: editsAll(a),
    scene: (path) => mayWrite(a, path, folders),
    folder,
    move: (from, to) => folder(from) && folder(to),
    trash: (path) => mayWriteTree(a, path, folders) && mayWrite(a, `.trash/${path}`, folders),
  }
}

/** A change the writer's role does not allow. */
export class ReadOnlyError extends Error {
  readonly code = 'read_only'
  constructor(readonly path: string) {
    super(`Your role in this project does not let you change ${path}`)
  }
}

/**
 * A shared project as a writer's role lets them change it. What the role allows goes to the
 * shared document; anything else is refused with `ReadOnlyError`, so it never reaches the
 * document (the server would refuse it, and every later change from that device with it).
 *
 * With an overlay, Shiro's own files under `.shiro/` that the role may not change (statistics,
 * order, settings) are kept there instead, on this device only, so reading a project never fails
 * on bookkeeping; comments and proposals are refused, since they are meant for others. Owners and
 * co-authors write straight through.
 */
export class RoleFs implements VaultFs {
  private readonly gone = new Set<string>()

  constructor(
    readonly shared: VaultFs,
    private readonly access: () => ProjectAccess,
    private readonly overlay: VaultFs | null = new MemoryFs(),
    /** Where the chapters are now, for roles per chapter (`docFolders` of the shared document). */
    private readonly folders: () => Folders = () => NO_FOLDERS,
    /**
     * A store on this device that outlives the session, for the writer's own files among those
     * kept aside (`OWN`): what they cut to the stash, the safety snapshots of their text. Without
     * one they are kept in the overlay, and gone when the app is closed.
     */
    private readonly device: VaultFs | null = null,
  ) {}

  /** Where a file kept aside goes: the device's lasting store for the writer's own files. */
  private store(path: string): VaultFs | null {
    return this.device && OWN.test(path) ? this.device : this.overlay
  }

  /** Where each scene is, for the roles of its readings; read from Manuscript when asked. */
  private async sceneMap(): Promise<Map<string, string>> {
    const texts: [string, string][] = []
    const walk = async (dir: string) => {
      for (const e of await this.shared.list(dir)) {
        const p = `${dir}/${e.name}`
        if (e.kind === 'dir') await walk(p)
        else if (p.endsWith('.md')) texts.push([p, (await this.shared.read(p)).slice(0, 4000)])
      }
    }
    await walk('Manuscript').catch(() => {})
    return scenePaths(texts)
  }

  /** A ledger or the findings: whether this change is the writer's to make, reading by reading. */
  private async keyedOk(path: string, text: string): Promise<boolean | null> {
    if (!LEDGER.test(path) && path !== FINDINGS_FILE) return null
    const a = this.access()
    if (editsAll(a)) return true
    let before: string | null = null
    try {
      if (await this.shared.exists(path)) before = await this.shared.read(path)
    } catch {
      before = null
    }
    return keyedWriteAllowed(a, path, before, text, await this.sceneMap(), this.folders()) ?? false
  }

  private ok(path: string) {
    return mayWrite(this.access(), path, this.folders())
  }
  /**
   * A scene's alternatives: the role of the scene's chapter, found from the scenes' ids. Null for
   * any other path. Never kept aside on the device: they are for everyone.
   */
  private async altOk(path: string, tree = false): Promise<boolean | null> {
    if (!isAlt(path) && path !== ALT_DIR) return null
    const a = this.access()
    if (editsAll(a)) return true
    if (path === ALT_DIR) return canEdit(topRole(a))
    const texts: [string, string][] = []
    const walk = async (dir: string) => {
      for (const e of await this.shared.list(dir)) {
        const p = `${dir}/${e.name}`
        if (e.kind === 'dir') await walk(p)
        else if (p.endsWith('.md')) texts.push([p, (await this.shared.read(p)).slice(0, 4000)])
      }
    }
    await walk('Manuscript').catch(() => {})
    const f = withAlternatives(this.folders(), texts)
    return tree ? mayWriteTree(a, path, f) : mayWrite(a, path, f)
  }
  private async suggestsOnly(path: string, text: string) {
    if (!maySuggestIn(this.access(), path, this.folders())) return false
    try {
      return onlySuggestions(await this.shared.read(path), text)
    } catch {
      return false
    }
  }
  /** Bookkeeping kept on the device; comments and proposals are for others to read. */
  private aside(path: string) {
    return (
      !!this.overlay &&
      path.startsWith('.shiro/') &&
      !isAlt(path) &&
      path !== ALT_DIR &&
      path !== COMMENTS_FILE &&
      !under(path, PROPOSALS_DIR)
    )
  }
  private async kept(path: string) {
    const store = this.store(path)
    if (!store) return false
    // A copy from an earlier session, when the role now writes the shared file: that one counts.
    if (store === this.device && this.ok(path)) return false
    return store.exists(path)
  }

  async list(dir: string): Promise<VaultEntry[]> {
    const out = new Map<string, VaultEntry>()
    for (const e of await this.shared.list(dir))
      if (!this.gone.has(dir ? `${dir}/${e.name}` : e.name)) out.set(e.name, e)
    for (const e of (await this.overlay?.list(dir)) ?? []) out.set(e.name, e)
    for (const e of (await this.device?.list(dir)) ?? [])
      if (!this.ok(dir ? `${dir}/${e.name}` : e.name)) out.set(e.name, e)
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name))
  }
  async read(path: string) {
    if (await this.kept(path)) return this.store(path)!.read(path)
    if (this.gone.has(path)) throw new Error(`No such file: ${path}`)
    return this.shared.read(path)
  }
  async readBytes(path: string) {
    if (await this.kept(path)) return this.store(path)!.readBytes(path)
    if (this.gone.has(path)) throw new Error(`No such file: ${path}`)
    return this.shared.readBytes(path)
  }
  async exists(path: string) {
    if (await this.kept(path)) return true
    return !this.gone.has(path) && this.shared.exists(path)
  }
  watchFile(path: string, cb: () => void) {
    return this.shared.watchFile?.(path, cb) ?? (() => {})
  }
  /**
   * The shared text with what the role allows there: written live when the writer may edit it,
   * suggestions only when they may suggest, else read only. A file kept aside on this device has
   * no live text.
   */
  liveText(path: string): LiveText | null {
    if (this.gone.has(path) || this.aside(path)) return null
    const live = this.shared.liveText?.(path)
    if (!live) return null
    return {
      ...live,
      can: () =>
        this.ok(path)
          ? live.can()
          : maySuggestIn(this.access(), path, this.folders())
            ? 'suggest'
            : 'read',
    }
  }
  async write(path: string, text: string) {
    if (LOCAL.test(path)) return this.shared.write(path, text)
    const alt = await this.altOk(path)
    if (alt !== null) {
      if (alt) return this.shared.write(path, text)
      throw new ReadOnlyError(path)
    }
    const keyed = await this.keyedOk(path, text)
    if (keyed !== null) {
      if (keyed) return this.shared.write(path, text)
      throw new ReadOnlyError(path)
    }
    if (this.ok(path)) return this.shared.write(path, text)
    // A writer who may suggest: a scene changed only by suggestions goes to everyone.
    if (await this.suggestsOnly(path, text)) return this.shared.write(path, text)
    if (!this.aside(path)) throw new ReadOnlyError(path)
    this.gone.delete(path)
    await this.store(path)!.write(path, text)
  }
  async writeBytes(path: string, data: Uint8Array) {
    if (LOCAL.test(path) || this.ok(path)) return this.shared.writeBytes(path, data)
    if (!this.aside(path)) throw new ReadOnlyError(path)
    this.gone.delete(path)
    await this.store(path)!.writeBytes(path, data)
  }
  async mkdir(path: string) {
    if (await this.shared.exists(path)) return
    if (LOCAL.test(path)) return this.shared.mkdir(path)
    const alt = await this.altOk(path)
    if (alt !== null) {
      if (alt) return this.shared.mkdir(path)
      throw new ReadOnlyError(path)
    }
    if (mayWriteDir(this.access(), path, this.folders())) return this.shared.mkdir(path)
    if (!this.aside(path)) throw new ReadOnlyError(path)
    await this.store(path)!.mkdir(path)
  }
  async rename(from: string, to: string) {
    if (LOCAL.test(from) && LOCAL.test(to)) return this.shared.rename(from, to)
    const altFrom = await this.altOk(from, true)
    const altTo = await this.altOk(to)
    if (altFrom !== null || altTo !== null) {
      const fromOk = altFrom ?? mayWriteTree(this.access(), from, this.folders())
      const toOk = altTo ?? mayWrite(this.access(), to, this.folders())
      if (fromOk && toOk) return this.shared.rename(from, to)
      throw new ReadOnlyError(from)
    }
    const a = this.access()
    const f = this.folders()
    if (mayWriteTree(a, from, f) && mayWrite(a, to, f)) return this.shared.rename(from, to)
    if (!this.aside(from) || !this.aside(to) || mayWrite(a, to, f)) throw new ReadOnlyError(from)
    await this.store(to)!.write(to, await this.read(from))
    await this.remove(from)
  }
  async remove(path: string) {
    // This device's own files are its own to remove, like an alternative the role may change.
    const alt = LOCAL.test(path) ? true : await this.altOk(path, true)
    if (alt !== null) {
      if (alt) return this.shared.remove(path)
      throw new ReadOnlyError(path)
    }
    if (mayWriteTree(this.access(), path, this.folders())) return this.shared.remove(path)
    if (!this.aside(path)) throw new ReadOnlyError(path)
    if (await this.kept(path)) await this.store(path)!.remove(path)
    if (await this.shared.exists(path)) this.gone.add(path)
  }
}
