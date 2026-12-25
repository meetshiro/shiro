import {
  listInbox,
  openInboxGroup,
  openLibraryBook,
  openSeriesWorld,
  readBookRules,
  readComments,
  searchLibrary,
  thirdLens,
  unfinishedLibrary,
  COMMENTS_FILE,
  type BookResult,
  type BookUnfinished,
  type EmbedRoute,
  type LibraryBook,
  type LibraryKind,
  type LibraryMeaning,
  type LibraryResult,
  type LibrarySource,
  type ProjectSummary,
  type Skipped,
} from '@shiro/core'
import { defineStore } from 'pinia'
import { computed, markRaw, shallowRef, watch } from 'vue'
import { useBackend } from '../backend/types'
import { useAiStore } from './ai'
import { useInboxStore } from './inbox'
import { useWorkspaceStore } from './workspace'

/** Books kept opened for the session, the least recently searched let go first. */
const CACHE = 40
/** The personal inbox's group, as Shiro Cloud's endpoint names it too. */
export const UNSORTED = 'unsorted'

export interface LibraryQuery {
  query: string
  mode?: 'text' | 'meaning'
  kinds?: LibraryKind[]
  status?: string[]
  /** Project ids, or `series:<id>` for a series' books and World; every book when absent. */
  projects?: string[]
  limit?: number
  /** An agent's search: what is hidden from Shiro stays out (docs/search/projects.md 5.3). */
  agent?: boolean
}

/**
 * Search across projects from Home (docs/search/projects.md): local books opened on this device one
 * at a time and kept for the session, cloud books searched by Shiro Cloud, the personal inbox and
 * each series' World as groups of their own. The same store answers `project search` on the
 * desktop's local API, without moving the writer's editor.
 */
export const useLibraryStore = defineStore('library', () => {
  const backend = useBackend()
  const workspace = useWorkspaceStore()
  const ai = useAiStore()

  // ---------------------------------------------------------------- opened books

  const cache = new Map<string, { key: string; book: LibraryBook; used: number }>()
  let tick = 0

  function cached(id: string, key: string, open: () => Promise<LibraryBook>) {
    const had = cache.get(id)
    if (had && had.key === key) {
      had.used = ++tick
      return Promise.resolve(had.book)
    }
    return open().then((book) => {
      cache.set(id, { key, book: markRaw(book), used: ++tick })
      if (cache.size > CACHE) {
        const oldest = [...cache.entries()].sort((a, b) => a[1].used - b[1].used)[0]!
        cache.delete(oldest[0])
      }
      return book
    })
  }

  /** Lets go of every opened book. */
  function forget() {
    cache.clear()
  }
  // Another account's books, or none: what this one opened goes.
  watch(
    () => backend.cloud?.state.account?.id ?? null,
    () => forget(),
  )

  /** The open book as it is now, live: its text is the workspace's, not a copy. */
  async function liveBook(p: ProjectSummary): Promise<LibraryBook> {
    const v = workspace.vault!
    return {
      id: p.id,
      title: v.project.title || p.title,
      vault: v,
      // A book in a series has the series' World, searched once on its own.
      world: p.series ? null : workspace.world,
      inbox: await listInbox(v.fs).catch(() => []),
      book: workspace.bookIndex,
      comments: readComments(await v.fs.read(COMMENTS_FILE).catch(() => null)),
      rules: await readBookRules(v.fs),
      fs: v.fs,
    }
  }

  /** In Home's order: the last changed first. */
  function ordered(): ProjectSummary[] {
    return [...workspace.projects].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  const isOpen = (id: string) => workspace.currentId === id && !!workspace.vault

  /** A project to search on this device, opened when its turn comes. */
  function localSource(p: ProjectSummary): LibrarySource {
    return {
      id: p.id,
      title: p.title,
      load: async () => {
        if (isOpen(p.id)) return { book: await liveBook(p) }
        // An encrypted cloud book is searched only in the copy this device opened: Shiro Cloud
        // cannot read it, and Home does not open it just to search it.
        if (p.e2e) return { skip: p.locked ? 'locked' : 'e2e' }
        const book = await cached(p.id, p.updatedAt, async () =>
          openLibraryBook(await backend.fs(p.id), {
            id: p.id,
            title: p.title,
            world: !p.series,
            ...(p.series ? { book: p.series.index } : {}),
          }),
        )
        return { book }
      },
    }
  }

  /** Each series' (or universe's) World once, from one of its books on this device. */
  async function seriesSources(list: ProjectSummary[]): Promise<LibrarySource[]> {
    if (!backend.groups) return []
    const out = new Map<string, LibrarySource>()
    const seen = new Set<string>()
    for (const p of list) {
      if (!p.series || p.storage === 'cloud') continue
      const name = p.series.universe ?? p.series.name
      if (seen.has(name)) continue
      seen.add(name)
      const groups = await backend.groups(p.id).catch(() => [])
      const owner = groups[groups.length - 1]
      if (!owner || out.has(owner.file.id)) continue
      const id = `series:${name}`
      const root = thirdLens(p.type) === 'world' ? 'World' : 'Research'
      out.set(owner.file.id, {
        id,
        title: owner.file.name,
        load: async () => ({
          book: await cached(id, String(workspace.worldVersion), () =>
            openSeriesWorld(owner.fs, { id, title: owner.file.name, root }),
          ),
        }),
      })
    }
    return [...out.values()]
  }

  function unsortedSource(title: string): LibrarySource | null {
    const fs = useInboxStore().personalFs
    if (!fs) return null
    return {
      id: UNSORTED,
      title,
      load: async () => ({ book: await openInboxGroup(fs, { id: UNSORTED, title }) }),
    }
  }

  const cloud = () => (backend.cloud?.state.account ? backend.cloud : null)

  /** Which books a query covers: all, some by id, or a series' books and World. */
  function chosen(o: LibraryQuery): ProjectSummary[] {
    const all = ordered()
    if (!o.projects?.length) return all
    const ids = new Set(o.projects)
    return all.filter(
      (p) =>
        ids.has(p.id) ||
        (!!p.series &&
          (ids.has(`series:${p.series.name}`) || ids.has(`series:${p.series.universe}`))),
    )
  }

  // ---------------------------------------------------------------- by meaning

  /** Whether meaning is offered: there is a search model and AI is on. */
  const meaningOffered = computed(() => !ai.toolsOff && !!ai.searchRef())

  /** The query embedded once, in the space of the writer's search model, when a book asks. */
  async function meaningOf(query: string): Promise<LibraryMeaning | null> {
    const r = ai.toolsOff ? null : ai.searchRef()
    if (!r) return null
    const e = await ai.embedder().catch(() => null)
    if (!e) return null
    const route: EmbedRoute = r.route === 'local' ? 'local' : r.route === 'cloud' ? 'cloud' : 'key'
    return {
      space: { id: e.space.id, keep: e.space.keep },
      route,
      vector: async () => (await e.embed([query], 'query'))[0] ?? null,
    }
  }

  // ---------------------------------------------------------------- search

  /**
   * Searches every book asked for, calling `onBook` as each is done. Local books first, then the
   * cloud's from the server, then Unsorted; the result keeps Home's order.
   */
  async function search(
    o: LibraryQuery,
    ctx: {
      signal?: AbortSignal
      onBook?: (r: BookResult) => void
      unsorted?: string
      progress?: (done: number, total: number) => void
    } = {},
  ): Promise<LibraryResult> {
    if (!workspace.loaded) await workspace.refresh()
    const list = chosen(o)
    const c = cloud()
    const onDevice = list.filter((p) => p.storage !== 'cloud' || !c || p.e2e || isOpen(p.id))
    const onServer = c ? list.filter((p) => !onDevice.includes(p)) : []
    const sources: LibrarySource[] = [
      ...onDevice.map(localSource),
      ...(o.kinds?.length && !o.kinds.includes('entry') ? [] : await seriesSources(onDevice)),
    ]
    const unsorted = !o.projects?.length && ctx.unsorted ? unsortedSource(ctx.unsorted) : null
    if (unsorted) sources.push(unsorted)
    const meaning = o.mode === 'meaning' ? await meaningOf(o.query) : null
    // One vector for this device and the server: made at most once.
    let made: Promise<Float32Array | null> | null = null
    const once = meaning
      ? { ...meaning, vector: () => (made ??= meaning.vector().catch(() => null)) }
      : null
    const total = sources.length + onServer.length
    let done = 0
    const step = () => ctx.progress?.(++done, total)
    const local = await searchLibrary(sources, o, {
      ...(ctx.signal ? { signal: ctx.signal } : {}),
      meaning: once,
      onBook: (r) => {
        step()
        ctx.onBook?.(r)
      },
    })
    const books = [...local.books]
    const skipped: Skipped[] = [...local.skipped]
    if (onServer.length && !ctx.signal?.aborted) {
      if (!c!.reachable)
        skipped.push(
          ...onServer.map((p) => ({ id: p.id, title: p.title, why: 'offline' as const })),
        )
      else {
        // The vector goes only where a book may compare with it; the server checks each book.
        const v = once && o.mode === 'meaning' ? await once.vector() : null
        try {
          const r = await c!.api.searchProjects({
            query: o.query,
            ...(o.mode ? { mode: o.mode } : {}),
            ...(o.kinds?.length ? { kinds: o.kinds } : {}),
            ...(o.status?.length ? { status: o.status } : {}),
            projects: onServer.map((p) => p.id),
            ...(o.limit ? { limit: o.limit } : {}),
            ...(o.agent ? { agent: true } : {}),
            ...(v && once
              ? { vector: { space: once.space.id, route: once.route, values: [...v] } }
              : {}),
          })
          for (const b of r.books) {
            books.push(b)
            step()
            ctx.onBook?.(b)
          }
          skipped.push(...r.skipped)
        } catch {
          skipped.push(
            ...onServer.map((p) => ({ id: p.id, title: p.title, why: 'unreadable' as const })),
          )
        }
      }
    }
    const order = new Map(list.map((p, i) => [p.id, i]))
    const at = (id: string) => order.get(id) ?? (id === UNSORTED ? Infinity : list.length)
    books.sort((a, b) => at(a.id) - at(b.id))
    return { books, skipped }
  }

  // ---------------------------------------------------------------- what is left

  async function unfinished(
    ctx: { signal?: AbortSignal; unsorted?: string } = {},
  ): Promise<{ books: BookUnfinished[]; skipped: Skipped[] }> {
    if (!workspace.loaded) await workspace.refresh()
    const list = ordered()
    const c = cloud()
    const onDevice = list.filter((p) => p.storage !== 'cloud' || !c || p.e2e || isOpen(p.id))
    const onServer = c ? list.filter((p) => !onDevice.includes(p)) : []
    const sources = onDevice.map(localSource)
    const unsorted = ctx.unsorted ? unsortedSource(ctx.unsorted) : null
    if (unsorted) sources.push(unsorted)
    const local = await unfinishedLibrary(sources, ctx.signal ? { signal: ctx.signal } : {})
    const books = [...local.books]
    const skipped = [...local.skipped]
    if (onServer.length && !ctx.signal?.aborted) {
      if (!c!.reachable)
        skipped.push(
          ...onServer.map((p) => ({ id: p.id, title: p.title, why: 'offline' as const })),
        )
      else
        try {
          const r = await c!.api.unfinishedProjects()
          const wanted = new Set(onServer.map((p) => p.id))
          books.push(...r.books.filter((b) => wanted.has(b.id)))
          skipped.push(...r.skipped.filter((s) => wanted.has(s.id)))
        } catch {
          skipped.push(
            ...onServer.map((p) => ({ id: p.id, title: p.title, why: 'unreadable' as const })),
          )
        }
    }
    return { books: books.sort((a, b) => b.total - a.total), skipped }
  }

  /** The statuses the books use, for the filter: each book's own list, names merged. */
  const statuses = shallowRef<string[]>([])
  async function loadStatuses() {
    const names = new Set<string>()
    for (const [, c] of cache) {
      const v = c.book.vault
      if (!v) continue
      for (const n of v.scenes()) {
        const s = n.meta.status
        if (typeof s === 'string' && s) names.add(s)
      }
    }
    const v = workspace.vault
    if (v)
      for (const n of v.scenes()) {
        const s = n.meta.status
        if (typeof s === 'string' && s) names.add(s)
      }
    statuses.value = [...names].sort((a, b) => a.localeCompare(b))
  }

  return {
    search,
    unfinished,
    forget,
    meaningOffered,
    statuses,
    loadStatuses,
  }
})
