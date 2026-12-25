import {
  appearances,
  basename,
  CALENDAR_STARTER,
  citationsByKey,
  claimStatus,
  factText,
  findMentions,
  KIND_FOLDERS,
  createCustomKind,
  customKindFolder,
  customKindOf,
  dirname,
  documentText,
  entryKindsOn,
  extensionsOn,
  isNoteFile,
  isWordDocument,
  join,
  mainImage,
  mediaType,
  renameInText,
  safeTitle,
  sourceKey,
  type CustomKind,
  type Entry,
  type EntryKind,
  type FolderOrder,
  type WorldSort,
} from '@shiro/core'
import { computed, inject, ref, watch, type InjectionKey } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { cleanName, type PickedFile } from '../drop/scan'
import { useMediaStore } from '../stores/media'
import { useNoticesStore } from '../stores/notices'
import { usePicturesStore } from '../stores/pictures'
import { useShiroStore } from '../stores/shiro'
import { useWorkspaceStore } from '../stores/workspace'

export type Selection =
  | { type: 'entry'; id: string }
  | { type: 'board'; id: string }
  /** A draft image or short being made with Shiro (docs/world/create.md). */
  | { type: 'create'; id: string }
  | { type: 'style' }
  | { type: 'map' }
  | { type: 'continuity' }
  | { type: 'trackers' }
  /** The series' threads, across its books (WorldThreads); only in a series. */
  | { type: 'threads' }
  | { type: 'queue' }
  /** World's home: its folders, pages and recent entries, like a drive's first page. */
  | { type: 'home' }
  /** One folder of the outline as a page of its own: a kind's, or one of the writer's. */
  | { type: 'folder'; key: string }
  /** While the World loads. */
  | { type: 'none' }

/**
 * A World page as presence shares it (`Peer.world`): `entry:<id>`, `board:<id>`, `folder:<key>`,
 * `view:<name>` or `home`. A draft being made is on this device only, so it is not shared.
 */
export function worldPlace(s: Selection): string | null {
  switch (s.type) {
    case 'entry':
    case 'board':
      return `${s.type}:${s.id}`
    case 'folder':
      return `folder:${s.key}`
    case 'home':
      return 'home'
    case 'create':
    case 'none':
      return null
    default:
      return `view:${s.type}`
  }
}

/** The World route's query for a page presence shares, or null for one this device cannot open. */
export function worldQuery(place: string): Record<string, string> | null {
  if (place === 'home') return { view: 'home' }
  const at = place.indexOf(':')
  const kind = place.slice(0, at)
  const id = place.slice(at + 1)
  if (!id) return null
  if (kind === 'entry' || kind === 'board' || kind === 'folder') return { [kind]: id }
  if (kind === 'view') return { view: id }
  return null
}

/**
 * A row of the World's outline: a folder inside a top folder (`path` inside it, `dir` under the
 * root), or an entry.
 */
export type OutlineNode =
  | {
      type: 'shelf'
      path: string
      dir: string
      name: string
      count: number
      children: OutlineNode[]
    }
  | { type: 'entry'; entry: Entry; children: OutlineNode[] }

/** A row at the root of the outline: a top folder, or a page with no kind. */
export type RootRow = { type: 'group'; group: OutlineGroup } | { type: 'entry'; entry: Entry }

/** A row's key in its folder's own order: `f:<folder name>` or `e:<entry id>`. */
export const rowKey = (n: OutlineNode | RootRow): string =>
  n.type === 'shelf'
    ? `f:${n.name}`
    : n.type === 'group'
      ? `f:${n.group.folder}`
      : `e:${n.entry.id}`

/** One folder of the outline: a kind's (Characters), or one of the writer's own (Factions). */
export interface OutlineGroup {
  key: string
  kind: EntryKind
  folder: string
  /** The folder's name as the writer made it; null for a kind's, which is translated. */
  own: string | null
  /** The writer's own kind whose folder it is (named after it), with its icon. */
  custom?: CustomKind
  count: number
  nodes: OutlineNode[]
}

/**
 * Where dropped files or a moved entry go: a folder and a shelf in it ('' for the folder itself);
 * folder '' is the root, where pages have no kind.
 */
export interface DropTarget {
  kind: EntryKind
  folder: string
  shelf: string
}

/** A file dropped on the World, already read. */
export interface DroppedFile {
  name: string
  data: Uint8Array
}

/** What a drop made: the entries, the folders, and what it could not take. */
export interface DropResult {
  made: number
  ids: string[]
  last?: Entry
  /** Every folder made, by its path under the root. */
  folders: string[]
  /** The folders made for the dropped folders themselves. */
  tops: string[]
  pictures: number
  unreadable: number
  /** Text too long for an entry's notes: the file is attached instead. */
  longText: number
  cancelled: boolean
}

/** The most text an entry's notes take from one file; past it, the file is attached instead. */
export const NOTE_TEXT_MAX = 200_000
/** Up to this many pictures dropped at once, Shiro names each; past it, none on its own. */
const SEE_AT_ONCE = 10

/**
 * What the World does with a dropped file: text and Markdown become notes; a Word, OpenDocument or
 * RTF document is attached, its text the notes of an entry made from it; any other file is
 * attached. Hidden files (".DS_Store") are left out.
 */
export function dropKind(name: string): 'text' | 'document' | 'media' | null {
  const base = name.slice(name.lastIndexOf('/') + 1)
  if (!base || base.startsWith('.')) return null
  return isNoteFile(base) ? 'text' : isWordDocument(base) ? 'document' : 'media'
}

/** Where a related entry opens: World by default, the pane itself beside the text in Write. */
/** Locked (docs/world, "Locks"): neither the writer nor Shiro changes the entry until it is unlocked. */
export const entryLocked = (e: Entry) => e.data.locked === true
/** What a locked entry may still change: the lock, and how the entry is shown and given to Shiro. */
const LOCK_FREE = new Set(['locked', 'include', 'pinned', 'image_view'])
const lockFree = (key: string) => LOCK_FREE.has(key)

/**
 * The entry New just made, until its page opens: that page puts the caret in the name, so the
 * writer types the real one over the placeholder.
 */
export const justMade = ref<string | null>(null)

export const OPEN_ENTRY: InjectionKey<(id: string) => void> = Symbol('openEntry')

/** What the World and Research lenses show, and the changes they make. */
export function useWorld() {
  const workspace = useWorkspaceStore()
  const route = useRoute()
  const router = useRouter()
  const { t } = useI18n()

  const world = computed(() => {
    void workspace.worldVersion
    return workspace.world
  })
  const research = computed(() => world.value?.root === 'Research')
  /**
   * A Carnet's World (docs/specs/2026-12-06-carnet.md): the whole project, folders that are only
   * folders, every kind of page in them, and no kinds' groups in the outline.
   */
  const carnet = computed(() => !!world.value?.carnet)
  // The kinds the book's extensions bring (book.ts), its series' included.
  const kinds = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? entryKindsOn(v.project, v.series) : []
  })
  // Diagrams and mind maps are on only when the writer turns them on (Settings › Notebook).
  const diagrams = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? extensionsOn(v.project, v.series).includes('diagrams') : false
  })

  const entries = computed(() => {
    void workspace.worldVersion
    return world.value?.list() ?? []
  })
  /** The entries and the pages (diagrams, mind maps), for the outline. */
  const everything = computed(() => {
    void workspace.worldVersion
    return world.value?.list(undefined, { pages: true }) ?? []
  })
  const boards = computed(() => {
    void workspace.worldVersion
    // A new array each time, so views that pick one board see its edits.
    return [...(world.value?.boards ?? [])]
  })

  /** The Claims folder's page shows only the claims that need a source. */
  const claimsOnly = computed(
    () => route.query.folder === 'claim' && route.query.filter === 'claims',
  )
  const needSource = computed(() =>
    entries.value.filter((e) => e.kind === 'claim' && claimStatus(e) === 'needs-source'),
  )

  /** Index groups in the handoff's order, with the kinds that hold entries or are defaults. */
  const groups = computed(() => {
    const all = everything.value
    const extra = [...new Set(all.map((e) => e.kind))].filter((k) => !kinds.value.includes(k))
    return [...kinds.value, ...extra].map((kind) => ({
      kind,
      entries: all.filter((e) => e.kind === kind),
    }))
  })

  /** The kinds' folders, so the writer's own folders can be told from them. */
  const kindFolders = new Set(Object.values(KIND_FOLDERS))
  /** The outline: one group per kind (in the index's order), then the writer's own folders. */
  const outline = computed<OutlineGroup[]>(() => {
    void workspace.worldVersion
    const w = world.value
    if (!w) return []
    // A Carnet: the writer's folders only, each holding its pages whatever their kind.
    if (w.carnet)
      return arrangeRoot(
        w.folders().map((folder) => {
          const list = everything.value.filter((e) => e.folder === folder)
          return {
            type: 'group' as const,
            group: {
              key: `own:${folder}`,
              kind: 'custom' as const,
              folder,
              own: folder,
              count: list.length,
              nodes: tree(folder, list),
            },
          }
        }),
      ).map((r) => (r as { group: OutlineGroup }).group)
    const own = w.folders().filter((f) => !kindFolders.has(f))
    const out: OutlineGroup[] = groups.value.map((g) => {
      const folder = KIND_FOLDERS[g.kind]
      const list = g.entries.filter(
        (e) => g.kind !== 'custom' || (e.folder !== '' && !own.includes(e.folder)),
      )
      return {
        key: g.kind,
        kind: g.kind,
        folder,
        own: null,
        count: list.length,
        nodes: tree(folder, list),
      }
    })
    for (const folder of own) {
      const list = entries.value.filter((e) => e.kind === 'custom' && e.folder === folder)
      const custom = workspace.customKinds.find((k) => customKindFolder(k) === folder)
      out.push({
        key: `own:${folder}`,
        kind: 'custom',
        folder,
        own: folder,
        ...(custom ? { custom } : {}),
        count: list.length,
        nodes: tree(folder, list),
      })
    }
    return arrangeRoot(out.map((group) => ({ type: 'group' as const, group }))).map(
      (r) => (r as { group: OutlineGroup }).group,
    )
  })

  /** Pages at the root, with no kind. */
  const loose = computed(() => {
    void workspace.worldVersion
    return everything.value.filter((e) => e.folder === '')
  })

  /** The root of the outline: the top folders and the pages there, in the root's order. */
  const rootRows = computed<RootRow[]>(() => [
    ...arrangeRoot([
      ...outline.value.map((group) => ({ type: 'group' as const, group })),
      ...loose.value.map((entry) => ({ type: 'entry' as const, entry })),
    ]),
  ])

  // ---------------------------------------------------------------- order

  /** Where each entry is first named in this book, and in how many scenes of the series. */
  const ranks = ref(new Map<string, { first: number; named: number }>())
  const bookSorts = computed(() => {
    void workspace.worldVersion
    const all = Object.values(world.value?.orders ?? {})
    return all.some((o) => o.sort === 'story' || o.sort === 'named')
  })
  watch(
    () =>
      [bookSorts.value, workspace.worldVersion, workspace.version, workspace.currentId] as const,
    async ([on]) => {
      if (!on) return
      const m = workspace.matcher
      const books = await workspace.seriesDocs()
      const next = new Map<string, { first: number; named: number }>()
      for (const b of books) {
        const here = b.id === workspace.currentId
        b.docs.forEach((d, i) => {
          for (const id of new Set(findMentions(d.body, m).map((x) => x.id))) {
            const r = next.get(id) ?? { first: Infinity, named: 0 }
            r.named++
            if (here) r.first = Math.min(r.first, i)
            next.set(id, r)
          }
        })
      }
      ranks.value = next
    },
    { immediate: true },
  )

  const byName = (a: string, b: string) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  const made = (e: Entry) => {
    const c = e.data.created
    const at = c instanceof Date ? c.getTime() : typeof c === 'string' ? Date.parse(c) : NaN
    return Number.isNaN(at) ? (e.edited ?? 0) : at
  }
  /** How two rows of one folder compare under a sort; folders by name where dates say nothing. */
  function compare(sort: WorldSort, a: Row, b: Row): number {
    if (sort === 'name' || (!a.entry && !b.entry)) return byName(a.name, b.name)
    if (!a.entry || !b.entry) return a.entry ? -1 : 1
    const r = (e: Entry) => ranks.value.get(e.id)
    const d =
      sort === 'edited'
        ? (b.entry.edited ?? 0) - (a.entry.edited ?? 0)
        : sort === 'made'
          ? made(b.entry) - made(a.entry)
          : sort === 'story'
            ? (r(a.entry)?.first ?? Infinity) - (r(b.entry)?.first ?? Infinity)
            : sort === 'named'
              ? (r(b.entry)?.named ?? 0) - (r(a.entry)?.named ?? 0)
              : 0
    return Number.isNaN(d) || d === 0 ? byName(a.name, b.name) : d
  }
  interface Row {
    key: string
    name: string
    folder: boolean
    entry?: Entry
  }
  /**
   * Puts one folder's rows in its order: the writer's own (rows it does not list yet go last, in
   * `fallback` order), or a sort, folders first unless turned off.
   */
  function arrange<T>(dir: string, items: T[], row: (x: T) => Row, rootDefault = false): T[] {
    const o: FolderOrder = world.value?.orderOf(dir) ?? {}
    const sort: WorldSort = o.sort ?? (rootDefault ? 'own' : 'name')
    const rows = items.map((x, i) => ({ x, i, r: row(x) }))
    if (sort === 'own') {
      const at = new Map((o.order ?? []).map((k, i) => [k, i]))
      const fall = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
        rootDefault ? a.i - b.i : byName(a.r.name, b.r.name)
      return rows
        .sort((a, b) => {
          const x = at.get(a.r.key) ?? Infinity
          const y = at.get(b.r.key) ?? Infinity
          return x === y ? fall(a, b) : x - y
        })
        .map((v) => v.x)
    }
    const sign = o.reverse ? -1 : 1
    const first = o.foldersFirst !== false
    return rows
      .sort((a, b) => {
        if (first && a.r.folder !== b.r.folder) return a.r.folder ? -1 : 1
        return sign * compare(sort, a.r, b.r)
      })
      .map((v) => v.x)
  }
  const groupName = (g: OutlineGroup) => g.own ?? t(`world.kinds.${g.kind}`)
  function arrangeRoot(rows: RootRow[]): RootRow[] {
    return arrange(
      '',
      rows,
      (r) =>
        r.type === 'group'
          ? { key: rowKey(r), name: groupName(r.group), folder: true }
          : { key: rowKey(r), name: r.entry.name, folder: false, entry: r.entry },
      true,
    )
  }
  const arrangeNodes = (dir: string, nodes: OutlineNode[]) =>
    arrange(dir, nodes, (n) =>
      n.type === 'shelf'
        ? { key: rowKey(n), name: n.name, folder: true }
        : { key: rowKey(n), name: n.entry.name, folder: false, entry: n.entry },
    )

  /** Folders first, then entries, each folder in its order; places sit inside the place named in their Inside field. */
  function tree(folder: string, list: Entry[]): OutlineNode[] {
    const shelves = new Map<string, OutlineNode & { type: 'shelf' }>()
    const root: OutlineNode[] = []
    for (const path of world.value?.shelves(folder) ?? []) {
      const node = {
        type: 'shelf' as const,
        path,
        dir: `${folder}/${path}`,
        name: path.slice(path.lastIndexOf('/') + 1),
        count: 0,
        children: [] as OutlineNode[],
      }
      shelves.set(path, node)
      const up = path.includes('/') ? shelves.get(path.slice(0, path.lastIndexOf('/'))) : undefined
      ;(up ? up.children : root).push(node)
    }
    const homes = new Map<OutlineNode[], Entry[]>()
    for (const e of list) {
      const home = (e.folder === folder && shelves.get(e.shelf)?.children) || root
      homes.set(home, [...(homes.get(home) ?? []), e])
      for (
        let s = e.folder === folder ? e.shelf : '';
        s;
        s = s.includes('/') ? s.slice(0, s.lastIndexOf('/')) : ''
      ) {
        const node = shelves.get(s)
        if (node) node.count++
      }
    }
    for (const [home, here] of homes) home.push(...nest(here))
    const sortIn = (dir: string, nodes: OutlineNode[]): OutlineNode[] =>
      arrangeNodes(dir, nodes).map((n) =>
        n.type === 'shelf' ? { ...n, children: sortIn(n.dir, n.children) } : n,
      )
    return sortIn(folder, root)
  }

  /** Entries in one place, with places inside the place their Inside field names, when it is here. */
  function nest(list: Entry[]): OutlineNode[] {
    const byName = new Map<string, Entry>()
    for (const e of list) for (const n of [e.name, ...e.aliases]) byName.set(n.toLowerCase(), e)
    const named = (e: Entry) => {
      if (e.kind !== 'place') return undefined
      const raw = factText(e.data.parent)
        .replace(/^\[\[|\]\]$/g, '')
        .trim()
        .toLowerCase()
      return raw ? byName.get(raw) : undefined
    }
    /** The place it sits in, unless that leads round in a loop back to it. */
    const parentOf = (e: Entry) => {
      const seen = new Set([e.id])
      for (let up = named(e); up; up = named(up)) {
        if (seen.has(up.id)) return undefined
        seen.add(up.id)
      }
      return named(e)
    }
    const nodes = new Map(
      list.map((e) => [e.id, { type: 'entry' as const, entry: e, children: [] as OutlineNode[] }]),
    )
    const top: OutlineNode[] = []
    for (const e of list) {
      const p = parentOf(e)
      if (p) nodes.get(p.id)!.children.push(nodes.get(e.id)!)
      else top.push(nodes.get(e.id)!)
    }
    return top
  }

  const selection = computed<Selection>(() => {
    const q = route.query
    if (typeof q.entry === 'string' && world.value?.get(q.entry))
      return { type: 'entry', id: q.entry }
    if (typeof q.board === 'string' && boards.value.some((b) => b.id === q.board))
      return { type: 'board', id: q.board }
    if (typeof q.create === 'string' && useMediaStore().drafts.has(q.create))
      return { type: 'create', id: q.create }
    if (q.view === 'style') return { type: 'style' }
    if (q.view === 'map') return { type: 'map' }
    if (q.view === 'continuity') return { type: 'continuity' }
    if (q.view === 'trackers') return { type: 'trackers' }
    if (q.view === 'threads' && workspace.series) return { type: 'threads' }
    if (q.view === 'queue') return { type: 'queue' }
    if (typeof q.folder === 'string' && outline.value.some((g) => g.key === q.folder))
      return { type: 'folder', key: q.folder }
    // By default, World's home (the rail sends World back to what was last open in it first).
    return world.value ? { type: 'home' } : { type: 'none' }
  })
  const entry = computed<Entry | null>(() => {
    // The World keeps the same object when an entry changes: read the version to see the edit.
    void workspace.worldVersion
    const s = selection.value
    return s.type === 'entry' ? (world.value?.get(s.id) ?? null) : null
  })

  function go(query: Record<string, string | undefined>) {
    void router.push({
      query: Object.fromEntries(Object.entries(query).filter(([, v]) => v)),
    })
  }
  const openEntry = inject(OPEN_ENTRY, null) ?? ((id: string) => go({ entry: id }))
  const openBoard = (id: string, pin?: string) => go({ board: id, pin })
  /** A new draft image or short, on a page of its own in the sheet. */
  function openCreate(kind: 'image' | 'video') {
    const d = useMediaStore().newDraft(kind)
    go({ create: d.id })
  }
  const openDraft = (id: string) => go({ create: id })
  const openStyle = () => go({ view: 'style' })
  const openMap = () => go({ view: 'map' })
  const openContinuity = () => go({ view: 'continuity' })
  const openTrackers = () => go({ view: 'trackers' })
  const openThreads = () => go({ view: 'threads' })
  const openQueue = () => go({ view: 'queue' })
  const openHome = () => go({ view: 'home' })
  const openFolder = (key: string) => go({ folder: key })
  const filterClaims = (only: boolean) =>
    go({ folder: 'claim', filter: only ? 'claims' : undefined })

  /** For each citation key, the scenes of this book that cite it. */
  const citations = computed(() => {
    void workspace.version
    void workspace.textChange
    const v = workspace.vault
    return v
      ? citationsByKey(v.scenes().map((n) => ({ id: n.id, body: v.bodyOf(n.id) })))
      : new Map<string, string[]>()
  })
  function citedIn(e: Entry): string[] {
    const k = sourceKey(e)
    return k ? (citations.value.get(k) ?? []) : []
  }

  // ---------------------------------------------------------------- changes

  async function create(
    kind: EntryKind,
    where: { folder?: string; shelf?: string; root?: boolean } = {},
    /** The notes a page starts with (a diagram's starter, a mind map's centre), from its name. */
    body?: (name: string) => string,
  ) {
    const w = world.value
    if (!w) return
    // A calendar starts from an example to rename, so its rules are there to edit (18.1).
    // A language's code comes from its real name, once the writer renames it.
    // In the folder of a kind of the writer's own, the entry is of that kind, as New makes it.
    // A Carnet's folders are only folders: a page made in one is a page.
    const mine =
      kind === 'custom' && where.folder && !carnet.value
        ? workspace.customKinds.find((k) => customKindFolder(k) === where.folder)
        : undefined
    const data =
      kind === 'calendar'
        ? structuredClone(CALENDAR_STARTER)
        : kind === 'language'
          ? { code: '' }
          : mine
            ? { type: mine.id }
            : {}
    const name =
      where.root || (carnet.value && kind === 'custom')
        ? t('world.newName.page')
        : t(`world.newName.${kind}`)
    let e = await w.create(kind, name, data, where)
    if (body) e = await w.update(e.id, {}, body(e.name))
    workspace.touchWorld()
    justMade.value = e.id
    openEntry(e.id)
    return e
  }

  /** The writer's own kinds, by name. */
  const customKinds = computed(() => workspace.customKinds)
  /**
   * An entry's kind as the writer reads it: their own kind's name, else Shiro's. A page with no
   * kind (`custom` with none of the writer's kinds) is a Page, as New's menu names it.
   */
  const kindName = (e: Pick<Entry, 'kind' | 'data'>) =>
    customKindOf(e, workspace.customKinds)?.name ??
    (e.kind === 'custom' ? t('world.newPage') : t(`world.kind.${e.kind}`))

  /** A new entry of one of the writer's kinds, in the folder named after it. */
  /** A new entry of one of the writer's kinds, in its folder; in a Carnet, `where` the writer is. */
  async function createOf(
    k: CustomKind,
    where?: { folder?: string; shelf?: string; root?: boolean },
  ) {
    const w = world.value
    if (!w) return
    const e = await w.create(
      'custom',
      t('world.newName.custom'),
      { type: k.id },
      w.carnet ? (where ?? { root: true }) : { folder: customKindFolder(k) },
    )
    workspace.touchWorld()
    justMade.value = e.id
    openEntry(e.id)
    return e
  }

  /** Makes a kind of the writer's own, then its first entry. */
  async function createKind(name: string) {
    const w = world.value
    if (!w || !name.trim()) return
    const k = await createCustomKind(w.fs, name)
    await workspace.loadCustomKinds()
    return createOf(k)
  }

  /** A new media board, in Media; in a Carnet, in `folder` (a path under the root) or the root. */
  async function createBoard(folder?: string) {
    const w = world.value
    if (!w) return
    const b = await w.createBoard(
      t('world.newName.media'),
      [],
      w.carnet ? (folder ?? '') : undefined,
    )
    workspace.touchWorld()
    openBoard(b.id)
  }

  async function update(id: string, patch: Record<string, unknown>, body?: string) {
    const w = world.value
    if (!w) return
    const was = w.get(id)
    // A locked entry keeps its content: only the lock itself and how it is shown may change.
    if (was && entryLocked(was) && (body !== undefined || !Object.keys(patch).every(lockFree)))
      return was
    const e = await w.update(id, patch, body)
    workspace.touchWorld()
    if (e.id !== id) openEntry(e.id)
    return e
  }

  /** Mentions of `name` in this book's text: how many, in how many scenes. */
  function mentionsOf(name: string) {
    const v = workspace.vault
    if (!v) return { count: 0, scenes: 0 }
    let count = 0
    let scenes = 0
    for (const n of v.scenes()) {
      const c = renameInText(v.bodyOf(n.id), name, name).count
      count += c
      if (c) scenes++
    }
    return { count, scenes }
  }

  async function rename(id: string, name: string) {
    const w = world.value
    if (!w || !name.trim()) return
    const e = w.get(id)
    if (e && entryLocked(e)) return
    await workspace.renameEntry(id, name.trim())
  }

  /** Rewrites a name in the text of this book, after a snapshot of each changed scene. */
  async function renameMentions(from: string, to: string): Promise<number> {
    const v = workspace.vault
    if (!v) return 0
    let total = 0
    const shiro = useShiroStore()
    const locked = (id: string) => shiro.isLocked(id)
    await v.history.batch({ what: 'renameEntity', label: from, detail: to }, async () => {
      for (const n of v.scenes()) {
        // A locked scene is not changed, here as in Replace.
        if (locked(n.id)) continue
        const { body, count } = renameInText(v.bodyOf(n.id), from, to)
        if (!count) continue
        await v.takeSnapshot(n.id, t('world.rename.snapshot', { name: from }))
        await v.saveScene(n.id, body)
        total += count
      }
    })
    workspace.touch()
    workspace.textChange++
    return total
  }

  // ---------------------------------------------------------------- folders and order

  /** The rows of a folder ('' for the root) by key, in the order the outline shows them. */
  function keysIn(dir: string): string[] {
    if (!dir) return rootRows.value.map(rowKey)
    const [top, ...rest] = dir.split('/')
    let nodes = outline.value.find((g) => g.folder === top)?.nodes ?? []
    for (const part of rest)
      nodes = nodes.find((n) => n.type === 'shelf' && n.name === part)?.children ?? []
    return nodes.map(rowKey)
  }

  /**
   * Puts a row of `dir` before or after another (`anchor` null: at the end). The folder takes the
   * writer's own order; when it was sorted another way, returns how it was, for Undo (8A).
   */
  async function placeRow(
    dir: string,
    key: string,
    anchor: string | null,
    where: 'before' | 'after',
  ): Promise<FolderOrder | null> {
    const w = world.value
    if (!w) return null
    const was = { ...w.orderOf(dir) }
    const keys = keysIn(dir).filter((k) => k !== key)
    let i = anchor ? keys.indexOf(anchor) : -1
    if (i < 0) i = keys.length
    else if (where === 'after') i++
    keys.splice(i, 0, key)
    await w.setOrder(dir, { sort: 'own', order: keys })
    workspace.touchWorld()
    // A folder inside sorts by name until told otherwise; the root keeps the writer's order.
    return (was.sort ?? (dir ? 'name' : 'own')) !== 'own' ? was : null
  }

  /** Gives a folder back the order it had (Undo after a drop switched it to the writer's own). */
  async function restoreOrder(dir: string, was: FolderOrder) {
    const w = world.value
    if (!w) return
    w.orders[dir] = { ...was }
    await w.setOrder(dir, {})
    workspace.touchWorld()
  }

  async function setSort(dir: string, patch: FolderOrder) {
    await world.value?.setOrder(dir, patch)
    workspace.touchWorld()
  }

  async function sortAll(sort: WorldSort) {
    await world.value?.sortAll(sort)
    workspace.touchWorld()
  }

  /** How many entries a folder holds, inside its folders too. */
  function entriesUnder(dir: string): number {
    return everything.value.filter((e) => {
      const at = [e.folder, e.shelf].filter(Boolean).join('/')
      return at === dir || at.startsWith(`${dir}/`)
    }).length
  }

  /** The kind a folder's entries take: its top folder's, or `custom` for the writer's own and the root. */
  function kindAt(dir: string): EntryKind {
    const top = dir.split('/')[0] ?? ''
    const hit = (Object.entries(KIND_FOLDERS) as [EntryKind, string][]).find(([, f]) => f === top)
    return hit ? hit[0] : 'custom'
  }

  /** Moves an entry into a folder by its path ('' for the root). */
  async function moveEntryTo(id: string, dir: string) {
    const w = world.value
    if (!w?.get(id)) return
    const moved = await w.moveInto(id, dir)
    workspace.touchWorld()
    if (selection.value.type === 'entry' && selection.value.id === id && moved.id !== id)
      openEntry(moved.id)
    return moved
  }

  /** Moves a folder into another ('' for the root). Returns its new path. */
  async function moveFolderTo(from: string, to: string) {
    const w = world.value
    if (!w) return
    const next = await w.moveFolder(from, to)
    workspace.touchWorld()
    return next
  }

  async function createFolderIn(parent: string, name: string) {
    const w = world.value
    if (!w || !name.trim()) return
    const dir = await w.createFolderIn(parent, name.trim())
    workspace.touchWorld()
    return dir
  }

  async function renameFolder(dir: string, name: string) {
    const w = world.value
    if (!w || !name.trim()) return
    const next = await w.renameFolder(dir, name.trim())
    workspace.touchWorld()
    return next
  }

  async function removeFolder(dir: string, mode: 'up' | 'trash') {
    await world.value?.removeFolder(dir, mode)
    workspace.touchWorld()
  }

  /** A copy of the entry beside it, named "… copy", opened. */
  async function duplicate(id: string) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e) return
    const copy = await w.duplicate(id, t('world.copyName', { name: e.name }))
    workspace.touchWorld()
    openEntry(copy.id)
    return copy
  }

  /** Gives an entry another kind: it moves into that kind's folder (Turn into). */
  const turnInto = (id: string, kind: EntryKind) => moveEntryTo(id, KIND_FOLDERS[kind])

  // ---------------------------------------------------------------- shelves

  /** The folder a target's entries are made in, when it is one of the writer's own. */
  const ownFolder = (to: DropTarget) => (kindFolders.has(to.folder) ? undefined : to.folder)

  async function moveEntry(id: string, to: DropTarget) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e) return
    const moved = await w.move(id, to.shelf, to.folder === e.folder ? undefined : to.folder)
    workspace.touchWorld()
    if (selection.value.type === 'entry' && selection.value.id === id && moved.id !== id)
      openEntry(moved.id)
    return moved
  }

  async function createShelf(folder: string, parent = '') {
    const w = world.value
    if (!w) return
    const shelf = await w.createShelf(folder, t('world.shelf.newName'), parent)
    workspace.touchWorld()
    return shelf
  }

  async function renameShelf(folder: string, shelf: string, name: string) {
    const w = world.value
    if (!w || !name.trim()) return
    const next = await w.renameShelf(folder, shelf, name.trim())
    workspace.touchWorld()
    return next
  }

  async function removeShelf(folder: string, shelf: string) {
    await world.value?.removeShelf(folder, shelf)
    workspace.touchWorld()
  }

  async function createFolder(name: string) {
    const w = world.value
    if (!w || !name.trim()) return
    const folder = await w.createFolder(name.trim())
    workspace.touchWorld()
    return folder
  }

  /**
   * Files dropped on a folder or a shelf (docs/world/README.md, "Dropping files"). Each text or
   * Markdown file becomes an entry with its text as notes; each Word, OpenDocument or RTF document
   * an entry with its text as notes and the file attached; any other file (a clip, a PDF, a
   * spreadsheet) an entry named after the file with the file attached. An image dropped on its own
   * becomes a picture in Pictures; one inside a dropped folder an entry of that folder. A dropped
   * folder comes in whole, its folders made inside the target, named "(copy 1)" and on when the
   * name is taken. Files are read one at a time; `signal` stops after the file being added.
   */
  async function dropTree(
    files: PickedFile[],
    folders: string[],
    to: DropTarget,
    opts: { step?: () => void; signal?: AbortSignal } = {},
  ): Promise<DropResult> {
    const r: DropResult = {
      made: 0,
      ids: [],
      folders: [],
      tops: [],
      pictures: 0,
      unreadable: 0,
      longText: 0,
      cancelled: false,
    }
    const w = world.value
    if (!w) return r
    const base = join(to.folder, to.shelf)
    // Each folder of the drop, by its path in the drop, to the folder made for it in the World.
    const made = new Map<string, string>()
    for (const f of folders) {
      const parent = f.includes('/') ? made.get(f.slice(0, f.lastIndexOf('/'))) : base
      if (parent === undefined) continue
      const name = await freeFolderName(parent, cleanName(f.slice(f.lastIndexOf('/') + 1)))
      const dir = await w.createFolderIn(parent, name)
      made.set(f, dir)
      r.folders.push(dir)
      if (!f.includes('/')) r.tops.push(dir)
    }
    const pictures: string[] = []
    for (const f of files) {
      if (opts.signal?.aborted) {
        r.cancelled = true
        break
      }
      const folder = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : ''
      const dir = folder ? made.get(folder) : base
      if (dir === undefined) continue
      let data: Uint8Array
      try {
        data = await f.read()
      } catch {
        r.unreadable++
        opts.step?.()
        continue
      }
      const kind = kindAt(dir)
      const [top = '', ...rest] = dir.split('/')
      const at: DropTarget = { kind, folder: top, shelf: rest.join('/') }
      const where = top ? { folder: ownFolder(at), shelf: at.shelf } : { root: true }
      const stem = cleanName(f.name.replace(/\.[^.]+$/, ''))
      const what = dropKind(f.name)
      let last: Entry | undefined
      if (what === 'text') {
        const text = decode(data)
        if (text.length > NOTE_TEXT_MAX) {
          r.longText++
          last = await w.addMedia((await w.create(kind, stem, {}, where)).id, f.name, data)
        } else last = await w.importText(kind, `${stem}.md`, text, where)
      } else if (what === 'media' && mediaType(f.name) === 'image' && !folder) {
        // An image on its own is a picture (docs/world/pictures.md), kept in Pictures: on one of
        // its folders when dropped there. Shiro names it and says what it shows, in the background.
        const e = await w.create('picture', stem, {}, kind === 'picture' ? { shelf: at.shelf } : {})
        last = await w.addMedia(e.id, f.name, data)
        pictures.push(last.id)
      } else if (what === 'document') {
        // A damaged document is still kept, with empty notes.
        const text = await documentText(f.name, data).catch(() => null)
        const e = await w.create(kind, stem, {}, where)
        last = await w.addMedia(e.id, f.name, data)
        if (text && text.text.length > NOTE_TEXT_MAX) r.longText++
        else if (text?.text.trim()) last = await w.update(e.id, {}, `${text.text.trim()}\n`)
      } else if (what === 'media') {
        last = await w.addMedia((await w.create(kind, stem, {}, where)).id, f.name, data)
      }
      opts.step?.()
      if (!last) continue
      r.ids.push(last.id)
      r.last = last
      r.made++
    }
    r.pictures = pictures.length
    workspace.touchWorld()
    // Only a few pictures are named by Shiro on their own: more would spend the writer's credits.
    if (pictures.length <= SEE_AT_ONCE) {
      const see = usePicturesStore()
      for (const id of pictures) void see.see(id)
    }
    return r
  }

  /**
   * A name for a folder made by a drop inside `parent`: its own, or "Name (copy 1)", "(copy 2)"…
   * when a folder of that name (any case) is there, or the name is one the World keeps.
   */
  async function freeFolderName(parent: string, name: string) {
    const w = world.value!
    const taken = new Set(
      w
        .allFolders()
        .filter((d) => dirname(d) === parent)
        .map((d) => basename(d).toLowerCase()),
    )
    if (!parent) {
      for (const f of Object.values(KIND_FOLDERS)) taken.add(f.toLowerCase())
      taken.add('media')
    }
    taken.add('assets')
    const free = async (n: string) =>
      !taken.has(n.toLowerCase()) && !(await w.fs.exists(join(w.root, parent, safeTitle(n))))
    if (await free(name)) return name
    for (let n = 1; ; n++) {
      const next = t('world.drop.copyName', { name, n })
      if (await free(next)) return next
    }
  }

  /** Takes a drop back: its entries and their files deleted for good, its folders removed. */
  async function undoDrop(r: Pick<DropResult, 'ids' | 'folders'>) {
    const w = world.value
    if (!w) return
    await w.erase(r.ids)
    await w.removeEmptyFolders(r.folders)
    workspace.touchWorld()
  }

  /** Files already read, dropped on a folder: as `dropTree`, without folders. */
  async function dropFiles(files: DroppedFile[], to: DropTarget) {
    const r = await dropTree(
      files.map((f) => ({
        path: f.name,
        name: f.name,
        size: f.data.length,
        read: async () => f.data,
      })),
      [],
      to,
    )
    return { ...r, skipped: files.length - r.made }
  }

  /**
   * Files dropped on an entry, a folder's included, all of them: text and Markdown join its notes
   * (attached instead when too long), and any other file (a document included) is attached to it.
   * `asFiles`: dropped on the entry's page rather than its portrait, so an image does not become
   * its main image when it has none (`image_view: none`, see `mainImage`).
   * Returns how many files were taken.
   */
  async function dropOnEntry(
    id: string,
    files: (DroppedFile | PickedFile)[],
    opts: { step?: () => void; signal?: AbortSignal; asFiles?: boolean } = {},
  ) {
    const w = world.value
    const r = { taken: 0, unreadable: 0, longText: 0, cancelled: false }
    const e = w?.get(id)
    if (!w || !e || entryLocked(e)) return r
    const hadMain = !!mainImage(e)
    for (const f of files) {
      if (opts.signal?.aborted) {
        r.cancelled = true
        break
      }
      let data: Uint8Array
      try {
        data = 'data' in f ? f.data : await f.read()
      } catch {
        r.unreadable++
        opts.step?.()
        continue
      }
      const what = dropKind(f.name)
      const text = what === 'text' ? decode(data).replace(/\r\n?/g, '\n').trim() : ''
      if (what === 'text' && text.length > NOTE_TEXT_MAX) r.longText++
      if (
        what === 'media' ||
        what === 'document' ||
        (what === 'text' && text.length > NOTE_TEXT_MAX)
      )
        await w.addMedia(id, f.name, data)
      else if (what === 'text') {
        const body = w.get(id)!.body.trimEnd()
        await w.update(id, {}, `${body ? `${body}\n\n` : ''}${text}\n`)
      }
      opts.step?.()
      if (what) r.taken++
    }
    const now = w.get(id)
    if (opts.asFiles && !hadMain && now && mainImage(now))
      await w.update(id, { image_view: 'none' })
    workspace.touchWorld()
    return r
  }

  /**
   * An image dropped or picked on an entry's portrait (or picture): it becomes the main image, and
   * the one before stays among the entry's files. Returns its path; null when nothing was taken.
   */
  async function setPortrait(id: string, file: DroppedFile | PickedFile) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e || entryLocked(e) || mediaType(file.name) !== 'image') return null
    const data = 'data' in file ? file.data : await file.read()
    const path = await w.addFile(e.folder, file.name, data)
    await makeMain(id, path)
    return path
  }

  /**
   * An image dropped or picked for an entry's cover: saved beside it and made its cover. The cover
   * before stays among the entry's files. Returns its path; null when nothing was taken.
   */
  async function setCoverFile(id: string, file: DroppedFile | PickedFile) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e || entryLocked(e) || mediaType(file.name) !== 'image') return null
    const data = 'data' in file ? file.data : await file.read()
    const path = await w.addFile(e.folder, file.name, data)
    await makeCover(id, path)
    return path
  }

  /**
   * One of an entry's files, or one just saved beside it, made its cover, shown from the middle.
   * It joins the entry's files when it is not among them yet, and stops being its main image.
   */
  async function makeCover(id: string, path: string) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e || entryLocked(e) || mediaType(path) !== 'image') return
    const media = e.media.includes(path) ? e.media : [...e.media, path]
    await w.update(id, { media, cover_image: path, cover_y: undefined })
    workspace.touchWorld()
  }

  /** Which part of the cover shows, 0 (its top) to 100 (its bottom); the middle is not kept. */
  async function moveCover(id: string, y: number) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e || entryLocked(e)) return
    const at = Math.min(100, Math.max(0, Math.round(y)))
    await w.update(id, { cover_y: at === 50 ? undefined : at })
    workspace.touchWorld()
  }

  /** One of an entry's files, or one just saved beside it, made its main image: first, and shown. */
  async function makeMain(id: string, path: string) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e || entryLocked(e) || mediaType(path) !== 'image') return
    const view = e.data.image_view === 'none' ? undefined : e.data.image_view
    // The cover made the portrait is the cover no more.
    const cover = e.data.cover_image === path ? { cover_image: undefined, cover_y: undefined } : {}
    await w.update(id, {
      media: [path, ...e.media.filter((m) => m !== path)],
      image_view: view,
      ...cover,
    })
    workspace.touchWorld()
  }

  /**
   * Sends an entry to the trash, with Undo on the notice that says so. The entry whose page is open
   * gives way to its folder's page (World's home for a page at the root), and Undo opens it again;
   * any other page stays as it is.
   */
  async function trash(id: string) {
    const w = world.value
    const e = w?.get(id)
    if (!w || !e || entryLocked(e)) return
    const shown = selection.value.type === 'entry' && selection.value.id === id
    const folder = outline.value.find((g) => g.folder === e.folder)?.key
    const path = e.path
    const name = e.name
    const trashed = await w.trash(id)
    workspace.touchWorld()
    if (shown) go(folder ? { folder } : { view: 'home' })
    let undone = false
    useNoticesStore().say({
      text: t('world.trashed', { name }),
      action: {
        label: t('itemMenu.undo'),
        run: () => {
          if (undone) return
          undone = true
          void w.untrash(trashed, path).then((back) => {
            workspace.touchWorld()
            if (back && shown) openEntry(back.id)
          })
        },
      },
    })
  }

  /** Words in the text that name an entry, for the editor's mention links. */
  function mentionsIn(text: string) {
    return findMentions(text, workspace.matcher)
  }

  return {
    world,
    research,
    carnet,
    kinds,
    diagrams,
    customKinds,
    kindName,
    createOf,
    createKind,
    entries,
    boards,
    groups,
    needSource,
    claimsOnly,
    selection,
    entry,
    openEntry,
    openBoard,
    openCreate,
    openDraft,
    openStyle,
    openMap,
    openContinuity,
    openTrackers,
    openThreads,
    openQueue,
    openHome,
    openFolder,
    filterClaims,
    citedIn,
    create,
    createBoard,
    update,
    rename,
    mentionsOf,
    renameMentions,
    trash,
    mentionsIn,
    outline,
    loose,
    rootRows,
    keysIn,
    placeRow,
    restoreOrder,
    setSort,
    sortAll,
    entriesUnder,
    kindAt,
    moveEntryTo,
    moveFolderTo,
    createFolderIn,
    renameFolder,
    removeFolder,
    duplicate,
    turnInto,
    moveEntry,
    createShelf,
    renameShelf,
    removeShelf,
    createFolder,
    dropFiles,
    dropTree,
    undoDrop,
    dropOnEntry,
    setPortrait,
    makeMain,
    makeCover,
    setCoverFile,
    moveCover,
  }
}

/** A text file's text: UTF-8, or Windows-1252 when it is not valid UTF-8 (older Windows files). */
function decode(data: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data).replace(/^\uFEFF/, '')
  } catch {
    return new TextDecoder('windows-1252').decode(data)
  }
}

/** Where each entry is named, across every book of the series. */
export function useAppearances() {
  const workspace = useWorkspaceStore()
  /** Scene ids per entry id, per book; recomputed when the World or the text changes. */
  const seen = ref<{ book: number; id: string | null; map: Map<string, string[]> }[]>([])
  watch(
    () => [workspace.worldVersion, workspace.version, workspace.textChange, workspace.currentId],
    async () => {
      const m = workspace.matcher
      const books = await workspace.seriesDocs()
      seen.value = books.map((b) => ({ book: b.book, id: b.id, map: appearances(b.docs, m) }))
    },
    { immediate: true },
  )
  function appearanceOf(id: string) {
    const per = seen.value.map((b) => ({ book: b.book, scenes: b.map.get(id)?.length ?? 0 }))
    return {
      scenes: per.reduce((s, b) => s + b.scenes, 0),
      books: per.filter((b) => b.scenes > 0).length,
      inThisBook: seen.value.find((b) => b.id === workspace.currentId)?.map.get(id) ?? [],
    }
  }

  return { appearanceOf }
}
